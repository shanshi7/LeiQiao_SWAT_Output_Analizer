import csv
import sys
import time

def extract_hru_data(input_path, output_path, target_gis="000010004"):
    print(f"Starting extraction for GIS: {target_gis}...")
    start_time = time.time()
    
    # 0-indexed column definitions based on character slices
    # LULC: 0-4, HRU: 4-9, GIS: 9-19, SUB: 19-24, MGT: 24-29, MON: 29-34, AREAkm2: 34-44
    # After 44, each column is 10 characters wide
    col_slices = [
        ("LULC", 0, 4),
        ("HRU", 4, 9),
        ("GIS", 9, 19),
        ("SUB", 19, 24),
        ("MGT", 24, 29),
        ("MON", 29, 34),
        ("AREAkm2", 34, 44)
    ]
    
    # Standard columns from index 44 onwards (each 10 chars wide)
    headers_after_44 = [
        "PRECIPmm", "SNOFALLmm", "SNOMELTmm", "IRRmm", "PETmm", "ETmm", 
        "SW_INITmm", "SW_ENDmm", "PERCmm", "GW_RCHGmm", "DA_RCHGmm", "REVAPmm", 
        "SA_IRRmm", "DA_IRRmm", "SA_STmm", "DA_STmm", "SURQ_GENmm", "SURQ_CNTmm", 
        "TLOSSmm", "LATQGENmm", "GW_Qmm", "WYLDmm", "DAILYCN", "TMP_AVdgC", 
        "TMP_MXdgC", "TMP_MNdgC", "SOL_TMPdgC", "SOLARMJ/m2", "SYLDt/ha", "USLEt/ha",
        "N_APPkg/ha", "P_APPkg/ha", "NAUTOkg/ha", "PAUTOkg/ha", "NGRZkg/ha", "PGRZkg/ha",
        "NCFRTkg/ha", "PCFRTkg/ha", "NRAINkg/ha", "NFIXkg/ha", "F-MNkg/ha", "A-MNkg/ha",
        "A-SNkg/ha", "F-MPkg/ha", "AO-LPkg/ha", "L-APkg/ha", "A-SPkg/ha", "DNITkg/ha",
        "NUPkg/ha", "PUPkg/ha", "ORGNkg/ha", "ORGPkg/ha", "SEDPkg/ha", "NSURQkg/ha",
        "NLATQkg/ha", "NO3Lkg/ha", "NO3GWkg/ha", "SOLPkg/ha", "P_GWkg/ha", "W_STRS",
        "TMP_STRS", "N_STRS", "P_STRS", "BIOMt/ha", "LAI", "YLDt/ha", "BACTPct",
        "BACTLPct", "WTAB_CLIm", "WTAB_SOLm", "SNOmm", "CMUPkg/ha", "CMTOTkg/ha",
        "QTILEmm", "TNO3kg/ha", "LNO3kg/ha", "GW_Q_Dmm", "LATQCNTmm"
    ]
    
    start_pos = 44
    for header in headers_after_44:
        col_slices.append((header, start_pos, start_pos + 10))
        start_pos += 10
        
    print(f"Defined {len(col_slices)} columns for extraction.")
    
    # We want to extract only the key variables to keep the extracted file small, 
    # but let's extract all of them or the most important ones.
    # The request asks for: precip, ET, runoff, soil water, groundwater recharge, storage, irrigation, water yield, lateral flow
    target_variables = [
        "LULC", "HRU", "GIS", "SUB", "MGT", "MON", "Year", "AREAkm2",
        "PRECIPmm", "ETmm", "SURQ_GENmm", "SW_ENDmm", "GW_RCHGmm",
        "SA_STmm", "DA_STmm", "IRRmm", "WYLDmm", "LATQGENmm",
        "GW_Qmm",    # Shallow aquifer groundwater discharge (baseflow) to stream
        "GW_Q_Dmm",  # Deep aquifer groundwater discharge to stream
        "REVAPmm"    # Revaporation: water moving from shallow aquifer to unsaturated zone
    ]
    
    output_rows = []
    
    current_year = 1
    prev_mon = None
    
    line_count = 0
    match_count = 0
    
    with open(input_path, 'r') as f:
        # Skip the first 8 header lines
        for _ in range(8):
            next(f)
            line_count += 1
            
        # Skip column header row (line 9)
        next(f)
        line_count += 1
        
        for line in f:
            line_count += 1
            if len(line) < 44:
                continue
                
            # Check the GIS column (indices 9 to 19)
            gis_val = line[9:19].strip()
            if gis_val == target_gis:
                match_count += 1
                row_data = {}
                
                # Parse slices
                for name, start, end in col_slices:
                    val_str = line[start:end].strip()
                    row_data[name] = val_str
                
                # Track year
                try:
                    mon = int(row_data["MON"])
                    if prev_mon is not None and mon < prev_mon:
                        current_year += 1
                    prev_mon = mon
                except ValueError:
                    pass
                
                row_data["Year"] = str(current_year)
                
                # Filter to target variables
                filtered_row = [row_data.get(var, "0.0") for var in target_variables]
                output_rows.append(filtered_row)
                
            if line_count % 100000 == 0:
                print(f"Processed {line_count} lines, found {match_count} matches...")
                
    # Write to CSV
    with open(output_path, 'w', newline='') as f_out:
        writer = csv.writer(f_out)
        writer.writerow(target_variables)
        writer.writerows(output_rows)
        
    end_time = time.time()
    print(f"Extraction completed in {end_time - start_time:.2f} seconds.")
    print(f"Total lines processed: {line_count}")
    print(f"Total target records found: {match_count}")
    print(f"Extracted data written to: {output_path}")

if __name__ == "__main__":
    input_file = "C:/renumbered_daymet_irrigation/output.hru"
    
    if len(sys.argv) > 1:
        target = sys.argv[1]
    else:
        target = "000010004"
        
    output_file = f"C:/Users/chaij/Downloads/antigravity/agy-cli-projects/hru_{target}_data.csv"
    extract_hru_data(input_file, output_file, target)

