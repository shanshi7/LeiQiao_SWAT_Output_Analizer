import os
import struct
import json
import time

def read_dbf(dbf_path):
    """
    Parses a dBase III/IV DBF file and returns a list of dictionaries (records).
    """
    if not os.path.exists(dbf_path):
        return []
        
    with open(dbf_path, 'rb') as f:
        header = f.read(32)
        if len(header) < 32:
            return []
        
        num_records, header_len, record_len = struct.unpack('<IHH', header[4:12])
        
        # Field descriptors (32 bytes each)
        num_fields = (header_len - 33) // 32
        fields = []
        for _ in range(num_fields):
            field_data = f.read(32)
            if len(field_data) < 32:
                break
            name = field_data[:11].strip(b'\x00').decode('utf-8', errors='ignore').strip()
            field_type = chr(field_data[11])
            length = field_data[16]
            fields.append((name, field_type, length))
            
        # Skip 0x0D field terminator (1 byte)
        f.read(1)
        
        # Read records
        records = []
        for _ in range(num_records):
            record_data = f.read(record_len)
            if len(record_data) < record_len:
                break
            
            # The first byte is the deletion flag (0x20/space for active, 0x2A/'*' for deleted)
            if record_data[0] == 0x2A:
                continue
                
            record = {}
            offset = 1
            for name, field_type, length in fields:
                val_bytes = record_data[offset:offset+length]
                offset += length
                val_str = val_bytes.decode('utf-8', errors='ignore').strip()
                
                if field_type in ('N', 'F'):
                    try:
                        if '.' in val_str:
                            val = float(val_str)
                        else:
                            val = int(val_str)
                    except ValueError:
                        val = 0
                elif field_type == 'L':
                    val = val_str.lower() in ('t', 'y', '1')
                else:
                    # Try to parse string as numeric value to handle numbers stored in character fields
                    try:
                        if '.' in val_str:
                            val = float(val_str)
                        else:
                            val = int(val_str)
                    except ValueError:
                        val = val_str
                record[name] = val
            records.append(record)
            
        return records

def read_shp(shp_path):
    """
    Parses an ESRI Shapefile (.shp) for Polygon/PolyLine types and returns GeoJSON-compatible geometries.
    """
    if not os.path.exists(shp_path):
        return []
        
    with open(shp_path, 'rb') as f:
        header = f.read(100)
        if len(header) < 100:
            return []
            
        # Unpack shape type at byte index 32
        shape_type = struct.unpack('<i', header[32:36])[0]
        
        # We handle Polygon (type 5) and PolyLine (type 3)
        shapes = []
        while True:
            rec_header = f.read(8)
            if len(rec_header) < 8:
                break
                
            rec_num, rec_len = struct.unpack('>ii', rec_header)
            rec_data = f.read(rec_len * 2) # Length in 16-bit words (2 bytes each)
            if len(rec_data) < rec_len * 2:
                break
                
            s_type = struct.unpack('<i', rec_data[:4])[0]
            if s_type == 0: # Null shape
                shapes.append(None)
                continue
                
            if s_type in (3, 5): # PolyLine or Polygon
                num_parts, num_points = struct.unpack('<ii', rec_data[36:44])
                
                # Read part index boundaries
                parts_end = 44 + num_parts * 4
                parts = list(struct.unpack(f'<{num_parts}i', rec_data[44:parts_end]))
                parts.append(num_points) # Sentinel
                
                # Read points coordinates (X, Y as doubles)
                points_format = f'<{num_points * 2}d'
                points_data = struct.unpack(points_format, rec_data[parts_end:parts_end + num_points * 16])
                
                # Reconstruct shapes into GeoJSON coordinates format
                polygon_parts = []
                for idx in range(num_parts):
                    start_pt = parts[idx]
                    end_pt = parts[idx + 1]
                    part_pts = []
                    for pt_idx in range(start_pt, end_pt):
                        x = points_data[pt_idx * 2]
                        y = points_data[pt_idx * 2 + 1]
                        # Leaflet GeoJSON requires [Longitude, Latitude] which corresponds to [X, Y] for WGS84
                        part_pts.append([x, y])
                    polygon_parts.append(part_pts)
                
                shapes.append({
                    "type": "Polygon" if s_type == 5 else "MultiLineString",
                    "coordinates": polygon_parts
                })
            else:
                shapes.append(None)
                
        return shapes

def get_subbasin_field_name(records):
    """
    Finds which field in the DBF records corresponds to the Subbasin ID.
    Looks for common names like SUB, SUBBASIN, Subbasin, or fallback fields.
    """
    if not records:
        return None
        
    first_rec = records[0]
    keys = list(first_rec.keys())
    
    # Try exact or close match
    for k in keys:
        k_upper = k.upper()
        if k_upper in ("SUB", "SUBBASIN", "SUB_ID", "SUB_BASIN", "ID", "SUBBASINID"):
            return k
            
    # Try substring
    for k in keys:
        if "SUB" in k.upper():
            return k
            
    # Try first numeric integer field
    for k, v in first_rec.items():
        if isinstance(v, int):
            return k
            
    return keys[0] if keys else None

def aggregate_subbasin_data(swat_dir):
    """
    Aggregates water budget fluxes from output.hru to subbasin-level annual averages.
    Caches the results to a JSON file to avoid parsing the huge output.hru on every request.
    """
    # Using 'subbasin_swat_annual_cache.json' to force rebuild from any daily-average cached files
    cache_path = os.path.join(swat_dir, "subbasin_swat_annual_cache.json")
    if os.path.exists(cache_path):
        try:
            with open(cache_path, 'r') as f:
                return json.load(f)
        except Exception:
            pass
            
    hru_path = os.path.join(swat_dir, "output.hru")
    if not os.path.exists(hru_path):
        return {}
        
    start_time = time.time()
    
    # Accumulate daily volumes (value * area) for each subbasin & year
    subbasin_yearly = {}
    current_year = 1
    prev_mon = None
    
    # Track static area of each subbasin using unique (subbasin, hru) keys
    subbasin_static_areas = {}
    seen_hrus = set()
    
    with open(hru_path, 'r') as f:
        # Skip the first 9 header lines
        for _ in range(9):
            next(f)
            
        for line in f:
            if len(line) < 264:
                continue
                
            # Parse Subbasin ID (indices 19 to 24)
            sub_str = line[19:24].strip()
            if not sub_str:
                continue
            sub = int(sub_str)
            
            # Parse HRU ID (indices 4 to 9) to track unique HRUs
            hru = int(line[4:9].strip())
            
            # Parse Day of Year / Mon (indices 29 to 34)
            mon = int(line[29:34].strip())
            
            # Increment year count when day of year wraps around
            if prev_mon is not None and mon < prev_mon:
                current_year += 1
            prev_mon = mon
            
            # Parse Area (indices 34 to 44)
            area = float(line[34:44].strip())
            
            # Accumulate static area for each unique HRU in each subbasin
            hru_key = (sub, hru)
            if hru_key not in seen_hrus:
                seen_hrus.add(hru_key)
                subbasin_static_areas[sub] = subbasin_static_areas.get(sub, 0.0) + area
            
            # Parse variables
            precip = float(line[44:54].strip())
            irr = float(line[74:84].strip())
            et = float(line[94:104].strip())
            runoff = float(line[204:214].strip())
            wyld = float(line[254:264].strip())
            
            if sub not in subbasin_yearly:
                subbasin_yearly[sub] = {}
            if current_year not in subbasin_yearly[sub]:
                subbasin_yearly[sub][current_year] = {
                    "precip_vol": 0.0,
                    "et_vol": 0.0,
                    "runoff_vol": 0.0,
                    "irr_vol": 0.0,
                    "wyld_vol": 0.0
                }
                
            y_data = subbasin_yearly[sub][current_year]
            y_data["precip_vol"] += precip * area
            y_data["et_vol"] += et * area
            y_data["runoff_vol"] += runoff * area
            y_data["irr_vol"] += irr * area
            y_data["wyld_vol"] += wyld * area
            
    # Calculate area-weighted annual averages for each subbasin
    subbasin_averages = {}
    for sub, years in subbasin_yearly.items():
        num_years = len(years)
        if num_years == 0:
            continue
            
        sum_precip = 0.0
        sum_et = 0.0
        sum_runoff = 0.0
        sum_irr = 0.0
        sum_wyld = 0.0
        
        # Get static area of this subbasin
        sub_area = subbasin_static_areas.get(sub, 0.0)
        
        for yr, y_data in years.items():
            if sub_area > 0:
                sum_precip += y_data["precip_vol"] / sub_area
                sum_et += y_data["et_vol"] / sub_area
                sum_runoff += y_data["runoff_vol"] / sub_area
                sum_irr += y_data["irr_vol"] / sub_area
                sum_wyld += y_data["wyld_vol"] / sub_area
                
        subbasin_averages[str(sub)] = {
            "PRECIPmm": sum_precip / num_years,
            "ETmm": sum_et / num_years,
            "SURQ_GENmm": sum_runoff / num_years,
            "IRRmm": sum_irr / num_years,
            "WYLDmm": sum_wyld / num_years
        }
        
    # Save cache
    try:
        with open(cache_path, 'w') as f:
            json.dump(subbasin_averages, f)
    except Exception as e:
        print(f"Failed to cache subbasin averages: {e}")
        
    print(f"Aggregated subbasins in {time.time() - start_time:.2f} seconds.")
    return subbasin_averages

def get_subbasins_geojson(workspace_dir, swat_dir):
    """
    Combines shapefile geometry, DBF attributes, and aggregated SWAT outputs
    into a single GeoJSON FeatureCollection.
    """
    shp_path = os.path.join(workspace_dir, "subbasins.shp")
    dbf_path = os.path.join(workspace_dir, "subbasins.dbf")
    
    shapes = read_shp(shp_path)
    records = read_dbf(dbf_path)
    
    if not shapes or not records:
        return {"type": "FeatureCollection", "features": []}
        
    # Find the field name representing Subbasin ID
    sub_field = get_subbasin_field_name(records)
    
    # Get aggregated SWAT outputs
    swat_data = aggregate_subbasin_data(swat_dir)
    
    features = []
    num_features = min(len(shapes), len(records))
    
    for i in range(num_features):
        shape = shapes[i]
        record = records[i]
        if shape is None:
            continue
            
        # Determine Subbasin ID
        sub_id_val = record.get(sub_field) if sub_field else None
        
        # Link SWAT variables if sub_id is available
        properties = dict(record)
        properties["_sub_id_field"] = sub_field
        properties["_sub_id"] = sub_id_val
        
        if sub_id_val is not None:
            sub_key = str(int(float(sub_id_val))) # normalise key to integer string
            if sub_key in swat_data:
                properties.update({
                    "SWAT_PRECIPmm": swat_data[sub_key]["PRECIPmm"],
                    "SWAT_ETmm": swat_data[sub_key]["ETmm"],
                    "SWAT_SURQ_GENmm": swat_data[sub_key]["SURQ_GENmm"],
                    "SWAT_IRRmm": swat_data[sub_key]["IRRmm"],
                    "SWAT_WYLDmm": swat_data[sub_key]["WYLDmm"]
                })
            else:
                properties.update({
                    "SWAT_PRECIPmm": 0.0,
                    "SWAT_ETmm": 0.0,
                    "SWAT_SURQ_GENmm": 0.0,
                    "SWAT_IRRmm": 0.0,
                    "SWAT_WYLDmm": 0.0
                })
        
        features.append({
            "type": "Feature",
            "geometry": shape,
            "properties": properties
        })
        
    return {
        "type": "FeatureCollection",
        "features": features
    }
