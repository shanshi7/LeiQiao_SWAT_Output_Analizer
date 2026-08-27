# SWAT Hydrologic Explorer 🌊 Map & Analytics Dashboard

SWAT Hydrologic Explorer is a web-based analytics dashboard and spatial visualization tool for the **Soil and Water Assessment Tool (SWAT)** model. It enables hydrologists, researchers, and water resource managers to dynamically extract HRU-level hydrologic flux data, perform multi-scale temporal analytics, and visualize spatial subbasin hydro-variables on an interactive GIS map.

---

## ✨ Key Features

### 📊 HRU Analytics Dashboard
* **Dynamic Output Folder Switcher**: Effortlessly switch between different SWAT run directories directly from the web interface.
* **Fast HRU Data Extraction**: Efficiently extract specific Hydrological Response Unit (HRU) records from large `output.hru` simulation files.
* **Multi-Scale Temporal Resolution**: Explore hydrologic variables at **Daily**, **Monthly**, **Annual**, or **Long-Term Monthly Climatology** resolutions.
* **Comprehensive Flux & Storage Analytics**: Interactive charts powered by [ApexCharts](https://apexcharts.com/) for tracking Precipitation, Evapotranspiration (ET), Surface Runoff, Irrigation, Baseflow, Recharge, and Aquifer/Soil Storage levels.
* **Data Preview & Export**: Preview parsed HRU records in an interactive table and export formatted datasets to CSV.

### 🗺️ GIS Map & Subbasin Explorer
* **Standalone Spatial Parser**: Built-in Python `.shp` / `.dbf` parser operating purely on Python standard libraries (no external GDAL/Fiona/GeoPandas dependencies required).
* **Area-Weighted SWAT Subbasin Aggregation**: Computes subbasin-level annual water budget totals (mm/year) from HRU simulations using static HRU spatial weights.
* **Interactive Dark Tile Mapping**: Leaflet.js map with custom-styled dark basemaps, smooth polygon hover highlighting, dynamic color ramps, and click-to-zoom controls.
* **Dynamic Hydro-Variable Display**: Color-code subbasin polygons by SWAT simulation fluxes (Annual Irrigation, Precipitation, ET, Surface Runoff, Water Yield) or attribute table variables (e.g. DBF fields like `Annual_irr`).
* **Smart Performance Caching**: Automatic JSON caching (`subbasin_swat_annual_cache.json`) speeds up map rendering to < 10ms on subsequent loads.

---

## 🛠️ Tech Stack

* **Backend**: Python 3 (Flask WSGI Web Framework)
* **Frontend**: HTML5, Vanilla CSS3 (Glassmorphic Dark Theme, Custom Properties, Responsive Grid/Flexbox), Vanilla JavaScript (ES6+ async fetch API)
* **Visualizations**: [ApexCharts.js](https://apexcharts.com/) (Interactive line/bar charts)
* **GIS & Mapping**: [Leaflet.js](https://leafletjs.com/) (OpenStreetMap tiles with custom CSS filters)

---

## 📁 File Structure

```text
agy-cli-projects/
├── static/
│   ├── css/
│   │   └── style.css            # Custom glassmorphic dark theme & Leaflet map styles
│   └── js/
│       └── main.js             # AJAX controller, chart builder, & Leaflet map renderer
├── templates/
│   └── index.html              # Main application template with tabbed navigation
├── app.py                      # Flask backend API server & route handlers
├── data_provider.py            # HRU data provider & statistical aggregation engine
├── extract_hru.py              # HRU binary/text output parsing subprocess
├── shape_reader.py            # Custom Shapefile/DBF parser & area-weighted SWAT aggregator
├── subbasins.shp / .dbf        # Spatial vector files for SWAT subbasins
├── requirements.txt            # Python dependencies
└── README.md                   # Project documentation
```

---

## 💻 Local Setup & Installation

### Prerequisites
* Python 3.10 or higher installed.

### Setup Instructions

1. **Navigate to the project folder**:
   ```bash
   cd C:\Users\chaij\Downloads\antigravity\agy-cli-projects
   ```

2. **Create and activate a virtual environment** *(recommended)*:
   ```bash
   # Windows PowerShell
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   ```

3. **Install dependencies**:
   ```bash
   pip install -r requirements.txt
   ```

4. **Launch the application**:
   ```bash
   python app.py
   ```

5. **Open in Browser**:
   Navigate to **`http://127.0.0.1:5000`** in your web browser.

---

## ☁️ Online Deployment

This app can be deployed to free hosting platforms such as **Render**, **Railway**, or **Hugging Face Spaces**.

* **Production WSGI**: Uses `gunicorn` (included in `requirements.txt`).
* **Deploy Command**: `gunicorn app:app`
* **Static Mode**: For lightweight cloud hosting, pre-extract CSV data and shapefile cache files so the app can run within free-tier memory and storage limits.

---

## 📄 License
This project is open-source under the MIT License.

