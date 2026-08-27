import os
import glob
from flask import Flask, jsonify, render_template, request
from data_provider import HRUDataProvider
from extract_hru import extract_hru_data

app = Flask(__name__)
providers = {}
WORKSPACE_DIR = "C:/Users/chaij/Downloads/antigravity/agy-cli-projects"
CURRENT_SWAT_DIR = "C:/renumbered_daymet_irrigation"

def get_available_hru_ids():
    """Scans current SWAT directory for files matching hru_*_data.csv and extracts HRU IDs."""
    pattern = os.path.join(CURRENT_SWAT_DIR, "hru_*_data.csv")
    files = glob.glob(pattern)
    hru_ids = []
    for f in files:
        basename = os.path.basename(f)
        # Extract XXXXX from hru_XXXXX_data.csv
        parts = basename.split("_")
        if len(parts) >= 2:
            hru_ids.append(parts[1])
    return sorted(list(set(hru_ids)))

def get_provider(hru_id):
    """Retrieve or initialize HRUDataProvider for a specific HRU."""
    global providers
    if hru_id not in providers:
        csv_path = os.path.join(CURRENT_SWAT_DIR, f"hru_{hru_id}_data.csv")
        if os.path.exists(csv_path):
            providers[hru_id] = HRUDataProvider(csv_path)
        else:
            raise FileNotFoundError(f"Data file for HRU {hru_id} not found.")
    return providers[hru_id]

@app.route('/')
def index():
    hru_ids = get_available_hru_ids()
    
    # If no files extracted yet, default to empty or trigger initial extraction
    # In our case we already have 000010003 and 000010004
    default_hru = "000010004" if "000010004" in hru_ids else (hru_ids[0] if hru_ids else None)
    
    metadata = {}
    if default_hru:
        try:
            dp = get_provider(default_hru)
            stats = dp.get_summary_stats()
            metadata = stats.get("metadata", {})
        except Exception:
            pass
            
    return render_template('index.html', metadata=metadata)

@app.route('/api/available-hrus')
def list_hrus():
    return jsonify({
        "success": True,
        "hru_ids": get_available_hru_ids()
    })

@app.route('/api/stats')
def get_stats():
    hru_id = request.args.get('hru', '000010004')
    try:
        dp = get_provider(hru_id)
        return jsonify(dp.get_summary_stats())
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 404

@app.route('/api/data')
def get_data():
    hru_id = request.args.get('hru', '000010004')
    scale = request.args.get('scale', 'monthly')
    year = request.args.get('year', 'all')
    
    try:
        dp = get_provider(hru_id)
        
        if scale == 'annual':
            data = dp.get_annual_data()
        elif scale == 'daily':
            if year == 'all':
                year = 1
            data = dp.get_daily_data(year)
        else: # monthly
            data = dp.get_monthly_data(year)
            
        return jsonify({
            "success": True,
            "scale": scale,
            "year": year,
            "hru": hru_id,
            "data": data
        })
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 404

@app.route('/api/folder', methods=['GET', 'POST'])
def handle_folder():
    global CURRENT_SWAT_DIR, providers
    if request.method == 'POST':
        data = request.get_json() or {}
        folder = data.get('folder', '').strip()
        if not folder:
            return jsonify({"success": False, "error": "Folder path is required"}), 400
        
        folder = os.path.normpath(folder).replace('\\', '/')
        
        if not os.path.exists(folder):
            return jsonify({"success": False, "error": f"Directory does not exist: {folder}"}), 400
            
        hru_file = os.path.join(folder, "output.hru")
        if not os.path.exists(hru_file):
            return jsonify({
                "success": False, 
                "error": f"Selected directory does not contain 'output.hru' file: {folder}"
            }), 400
            
        CURRENT_SWAT_DIR = folder
        providers.clear()
        
        return jsonify({
            "success": True,
            "folder": CURRENT_SWAT_DIR,
            "hru_ids": get_available_hru_ids()
        })
    else:
        return jsonify({
            "success": True,
            "folder": CURRENT_SWAT_DIR
        })

@app.route('/api/extract', methods=['POST'])
def extract_new_hru():
    data = request.get_json() or {}
    hru_id = data.get('hru_id', '').strip()
    
    if not hru_id:
        return jsonify({"success": False, "error": "HRU ID is required"}), 400
        
    swat_hru_file = os.path.join(CURRENT_SWAT_DIR, "output.hru")
    if not os.path.exists(swat_hru_file):
        return jsonify({"success": False, "error": f"SWAT output.hru file not found in {CURRENT_SWAT_DIR}."}), 500
        
    output_path = os.path.join(CURRENT_SWAT_DIR, f"hru_{hru_id}_data.csv")
    
    try:
        # Extract the data synchronously (takes ~8 seconds)
        extract_hru_data(swat_hru_file, output_path, hru_id)
        
        # Verify the file was created and has data
        if os.path.exists(output_path) and os.path.getsize(output_path) > 100:
            # Force reload/initialize the provider for this HRU
            if hru_id in providers:
                del providers[hru_id]
            get_provider(hru_id)
            
            return jsonify({
                "success": True,
                "message": f"Successfully extracted data for HRU {hru_id}",
                "hru_id": hru_id
            })
        else:
            return jsonify({"success": False, "error": "Extraction failed. HRU ID may not exist in the SWAT outputs."}), 400
            
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500

@app.route('/api/subbasins')
def get_subbasins():
    try:
        from shape_reader import get_subbasins_geojson
        geojson = get_subbasins_geojson(WORKSPACE_DIR, CURRENT_SWAT_DIR)
        return jsonify(geojson)
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
