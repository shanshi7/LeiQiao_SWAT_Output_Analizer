// SWAT Explorer Frontend Logic
let apiData = [];
let metadata = {};
let mainChart = null;
let storageChart = null;
let climatologyChart = null;
let currentHRU = '000010004'; // active HRU ID

// Leaflet Map globals
let map = null;
let geojsonLayer = null;
let subbasinsGeoJSON = null;
let detailsLocked = false;

// DOM Elements
const scaleSelect = document.getElementById('scale-select');
const yearSelect = document.getElementById('year-select');
const yearSelectGroup = document.getElementById('year-select-group');
const downloadBtn = document.getElementById('download-csv-btn');
const tableHeadersRow = document.getElementById('table-headers-row');
const tableBody = document.getElementById('table-body');
const hruSelect = document.getElementById('hru-select');
const newHruInput = document.getElementById('new-hru-input');
const extractHruBtn = document.getElementById('extract-hru-btn');
const extractionSpinner = document.getElementById('extraction-spinner');
const btnText = document.getElementById('btn-text');

// Folder selection elements
const folderPathInput = document.getElementById('folder-path-input');
const setFolderBtn = document.getElementById('set-folder-btn');
const footerWorkspaceLink = document.getElementById('footer-workspace-link');
const footerWorkspaceText = document.getElementById('footer-workspace-text');

// Checkbox elements
const checkboxes = document.querySelectorAll('.checkbox-grid input[type="checkbox"]');

// Month Names mapping
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Colors definition matching style.css variables
const VAR_COLORS = {
  PRECIPmm: '#38bdf8',
  ETmm: '#f43f5e',
  SURQ_GENmm: '#fb923c',
  GW_RCHGmm: '#10b981',
  IRRmm: '#a855f7',
  LATQGENmm: '#facc15',
  WYLDmm: '#14b8a6',
  GW_Qmm: '#f472b6',
  GW_Q_Dmm: '#ec4899',
  REVAPmm: '#fb7185',
  SW_ENDmm: '#e2e8f0',
  SA_STmm: '#60a5fa',
  DA_STmm: '#3b82f6'
};

// ─── Initialize Application ───────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  await loadActiveFolder();
  await loadAvailableHRUs();
  
  if (hruSelect.value) {
    currentHRU = hruSelect.value;
    await loadMetadata(currentHRU);
    await refreshData();
    await loadPermanentClimatology(currentHRU);
  } else {
    currentHRU = '';
    // Reset metadata badges
    document.getElementById('meta-gis-id').innerText = '-';
    document.getElementById('meta-lulc').innerText = '-';
    document.getElementById('meta-sub').innerText = '-';
    document.getElementById('meta-area').innerText = '-';

    // Reset stat cards
    document.getElementById('stat-precip').innerText = '0.0';
    document.getElementById('stat-et').innerText = '0.0';
    document.getElementById('stat-runoff').innerText = '0.0';
    document.getElementById('stat-groundwater-flow').innerText = '0.0';
    document.getElementById('stat-irr').innerText = '0.0';
    document.getElementById('stat-sw').innerText = '0.0';

    yearSelect.innerHTML = '';
    apiData = [];
    
    if (mainChart) mainChart.destroy(); mainChart = null;
    if (storageChart) storageChart.destroy(); storageChart = null;
    if (climatologyChart) climatologyChart.destroy(); climatologyChart = null;
    tableHeadersRow.innerHTML = '';
    tableBody.innerHTML = '<tr><td colspan="100" style="text-align:center;">No HRU data loaded. Enter a GIS ID above and click Extract.</td></tr>';
  }
});

// ─── Event Listeners Setup ────────────────────────────────────────────────────
function setupEventListeners() {
  scaleSelect.addEventListener('change', () => {
    handleScaleChange();
    refreshData();
  });

  yearSelect.addEventListener('change', () => refreshData());

  checkboxes.forEach(chk => {
    chk.addEventListener('change', () => updateChartsVisibility());
  });

  downloadBtn.addEventListener('click', () => exportToCSV());

  // ── HRU dropdown: switch to selected HRU ──
  hruSelect.addEventListener('change', async () => {
    currentHRU = hruSelect.value;
    await loadMetadata(currentHRU);
    await refreshData();
    await loadPermanentClimatology(currentHRU);
    showToast(`Switched to HRU ${currentHRU}`, 'success');
  });

  // ── Extract New HRU button ──
  extractHruBtn.addEventListener('click', () => extractNewHRU());

  // Allow pressing Enter in input field
  newHruInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') extractNewHRU();
  });

  // ── Folder Selection Listeners ──
  setFolderBtn.addEventListener('click', () => updateActiveFolder());
  folderPathInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') updateActiveFolder();
  });
}

// ─── Load Current Active Folder ───────────────────────────────────────────────
async function loadActiveFolder() {
  try {
    const response = await fetch('/api/folder');
    const result = await response.json();
    if (result.success && result.folder) {
      folderPathInput.value = result.folder;
      updateFooterWorkspace(result.folder);
    }
  } catch (err) {
    console.error('Error loading active folder:', err);
  }
}

function updateFooterWorkspace(folder) {
  if (footerWorkspaceLink && footerWorkspaceText) {
    const cleanPath = folder.replace(/\\/g, '/');
    footerWorkspaceLink.href = `file:///${cleanPath}`;
    footerWorkspaceText.innerText = folder;
  }
}

// ─── Update Active Folder ─────────────────────────────────────────────────────
async function updateActiveFolder() {
  const folder = folderPathInput.value.trim();
  if (!folder) {
    showToast('Please enter a valid folder path', 'error');
    return;
  }

  setFolderBtn.disabled = true;
  setFolderBtn.innerText = 'Setting...';

  try {
    const response = await fetch('/api/folder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folder: folder })
    });

    const result = await response.json();

    if (result.success) {
      showToast(`✓ Active folder set to: ${result.folder}`, 'success');
      updateFooterWorkspace(result.folder);
      folderPathInput.value = result.folder;

      // Reload HRUs list
      await loadAvailableHRUs();
      
      // Reload map data if initialized
      if (map) {
        await loadMapData();
      }
      
      // If we have some HRU IDs, select the first one, else reset
      if (result.hru_ids && result.hru_ids.length > 0) {
        currentHRU = result.hru_ids[0];
        hruSelect.value = currentHRU;
        await loadMetadata(currentHRU);
        await refreshData();
        await loadPermanentClimatology(currentHRU);
      } else {
        currentHRU = '';
        hruSelect.innerHTML = '';
        
        // Reset metadata badges
        document.getElementById('meta-gis-id').innerText = '-';
        document.getElementById('meta-lulc').innerText = '-';
        document.getElementById('meta-sub').innerText = '-';
        document.getElementById('meta-area').innerText = '-';

        // Reset stat cards
        document.getElementById('stat-precip').innerText = '0.0';
        document.getElementById('stat-et').innerText = '0.0';
        document.getElementById('stat-runoff').innerText = '0.0';
        document.getElementById('stat-groundwater-flow').innerText = '0.0';
        document.getElementById('stat-irr').innerText = '0.0';
        document.getElementById('stat-sw').innerText = '0.0';

        yearSelect.innerHTML = '';
        apiData = [];
        
        if (mainChart) mainChart.destroy(); mainChart = null;
        if (storageChart) storageChart.destroy(); storageChart = null;
        if (climatologyChart) climatologyChart.destroy(); climatologyChart = null;
        tableHeadersRow.innerHTML = '';
        tableBody.innerHTML = '<tr><td colspan="100" style="text-align:center;">No HRU data loaded. Enter a GIS ID above and click Extract.</td></tr>';
      }
    } else {
      showToast(`✗ ${result.error}`, 'error');
    }
  } catch (err) {
    showToast(`✗ Network error: ${err.message}`, 'error');
  } finally {
    setFolderBtn.disabled = false;
    setFolderBtn.innerText = 'Set';
  }
}

// ─── Load Available HRUs into Dropdown ───────────────────────────────────────
async function loadAvailableHRUs(selectAfterLoad = null) {
  try {
    const response = await fetch('/api/available-hrus');
    const result = await response.json();
    const ids = result.hru_ids || [];

    hruSelect.innerHTML = '';
    ids.forEach(id => {
      const opt = document.createElement('option');
      opt.value = id;
      opt.innerText = id;
      if (id === (selectAfterLoad || currentHRU)) opt.selected = true;
      hruSelect.appendChild(opt);
    });

    // If selectAfterLoad is specified, update currentHRU
    if (selectAfterLoad && ids.includes(selectAfterLoad)) {
      currentHRU = selectAfterLoad;
      hruSelect.value = currentHRU;
    } else if (ids.length > 0 && !ids.includes(currentHRU)) {
      currentHRU = ids[0];
      hruSelect.value = currentHRU;
    }
  } catch (err) {
    console.error('Error loading available HRUs:', err);
  }
}

// ─── Extract New HRU from SWAT file ──────────────────────────────────────────
async function extractNewHRU() {
  const hruId = newHruInput.value.trim();
  if (!hruId) {
    showToast('Please enter a valid HRU GIS ID (e.g. 000010002)', 'error');
    return;
  }

  // Set loading state
  extractHruBtn.disabled = true;
  btnText.innerText = 'Extracting...';
  extractionSpinner.style.display = 'inline-block';
  showToast(`Extracting HRU ${hruId} from output.hru... (~10 seconds)`, 'info');

  try {
    const response = await fetch('/api/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hru_id: hruId })
    });

    const result = await response.json();

    if (result.success) {
      showToast(`✓ ${result.message}`, 'success');
      newHruInput.value = '';

      // Reload HRU list, select the new one, and refresh all data
      await loadAvailableHRUs(hruId);
      await loadMetadata(currentHRU);
      await refreshData();
      await loadPermanentClimatology(currentHRU);
    } else {
      showToast(`✗ ${result.error}`, 'error');
    }
  } catch (err) {
    showToast(`✗ Network error: ${err.message}`, 'error');
  } finally {
    // Reset button state
    extractHruBtn.disabled = false;
    btnText.innerText = 'Extract';
    extractionSpinner.style.display = 'none';
  }
}

// ─── Adjust year selector based on time scale ────────────────────────────────
function handleScaleChange() {
  const scale = scaleSelect.value;
  if (scale === 'daily' || scale === 'monthly-sequential') {
    yearSelectGroup.style.display = 'flex';
  } else {
    yearSelectGroup.style.display = 'none';
  }
}

// ─── Load Metadata & Stats for a given HRU ───────────────────────────────────
async function loadMetadata(hruId) {
  try {
    const response = await fetch(`/api/stats?hru=${hruId}`);
    const result = await response.json();

    if (!result.metadata) return;
    metadata = result.metadata;

    // Update metadata badges
    document.getElementById('meta-gis-id').innerText = metadata.GIS;
    document.getElementById('meta-lulc').innerText = metadata.LULC;
    document.getElementById('meta-sub').innerText = metadata.SUB;
    document.getElementById('meta-area').innerText = `${parseFloat(metadata.AREAkm2).toFixed(3)} km²`;

    // Update stat cards
    document.getElementById('stat-precip').innerText = result.annual_averages.PRECIPmm.toFixed(1);
    document.getElementById('stat-et').innerText = result.annual_averages.ETmm.toFixed(1);
    document.getElementById('stat-runoff').innerText = result.annual_averages.SURQ_GENmm.toFixed(1);
    document.getElementById('stat-groundwater-flow').innerText = result.annual_averages.GW_Qmm.toFixed(1);
    document.getElementById('stat-irr').innerText = result.annual_averages.IRRmm.toFixed(1);
    document.getElementById('stat-sw').innerText = result.mean_states.SW_ENDmm.toFixed(1);

    // Repopulate year dropdown
    yearSelect.innerHTML = '';
    for (let yr = 1; yr <= metadata.NumYears; yr++) {
      const opt = document.createElement('option');
      opt.value = yr;
      opt.innerText = `Year ${yr}`;
      yearSelect.appendChild(opt);
    }
  } catch (err) {
    console.error('Error loading metadata:', err);
  }
}

// ─── Fetch Climatology for Card 3 ────────────────────────────────────────────
async function loadPermanentClimatology(hruId) {
  try {
    const response = await fetch(`/api/data?hru=${hruId}&scale=monthly&year=all`);
    const result = await response.json();
    renderClimatologyChart(result.data);
  } catch (err) {
    console.error('Error loading climatology:', err);
  }
}

// ─── Fetch filtered data & re-render charts + table ──────────────────────────
async function refreshData() {
  const scale = scaleSelect.value;
  const year = yearSelect.value || 1;

  let apiScale = scale;
  let apiYear = 'all';

  if (scale === 'monthly-climatology') {
    apiScale = 'monthly';
    apiYear = 'all';
  } else if (scale === 'monthly-sequential') {
    apiScale = 'monthly';
    apiYear = year;
  } else if (scale === 'daily') {
    apiScale = 'daily';
    apiYear = year;
  } else if (scale === 'annual') {
    apiScale = 'annual';
    apiYear = 'all';
  }

  try {
    const response = await fetch(`/api/data?hru=${currentHRU}&scale=${apiScale}&year=${apiYear}`);
    const result = await response.json();
    apiData = result.data;

    renderMainBudgetChart();
    renderStorageChart();
    renderDataTable();
  } catch (err) {
    console.error('Error loading chart data:', err);
  }
}

// ─── X-Axis Label Helper ──────────────────────────────────────────────────────
function getXAxisLabels(data) {
  const scale = scaleSelect.value;
  if (scale === 'monthly-climatology') return MONTH_NAMES;
  if (scale === 'monthly-sequential') return data.map(r => `${MONTH_NAMES[r.Month - 1]}`);
  if (scale === 'annual') return data.map(r => `Yr ${r.Year}`);
  return data.map(r => `Day ${r.MON}`);
}

// ─── Chart 1: Hydrologic Fluxes ──────────────────────────────────────────────
function renderMainBudgetChart() {
  const xLabels = getXAxisLabels(apiData);

  const seriesConfig = [
    { key: 'PRECIPmm', name: 'Precipitation', type: 'column' },
    { key: 'IRRmm', name: 'Irrigation', type: 'column' },
    { key: 'ETmm', name: 'Evapotranspiration', type: 'line' },
    { key: 'SURQ_GENmm', name: 'Surface Runoff', type: 'line' },
    { key: 'GW_RCHGmm', name: 'GW Recharge', type: 'line' },
    { key: 'LATQGENmm', name: 'Lateral Flow', type: 'line' },
    { key: 'WYLDmm', name: 'Water Yield', type: 'line' },
    { key: 'GW_Qmm', name: 'Shallow GW Discharge', type: 'line' },
    { key: 'GW_Q_Dmm', name: 'Deep GW Discharge', type: 'line' },
    { key: 'REVAPmm', name: 'Revaporation', type: 'line' }
  ];

  const series = [];
  const colors = [];

  seriesConfig.forEach(cfg => {
    const chk = document.querySelector(`input[data-var="${cfg.key}"]`);
    if (chk && chk.checked) {
      series.push({
        name: cfg.name,
        type: cfg.type,
        data: apiData.map(r => parseFloat(r[cfg.key]).toFixed(2))
      });
      colors.push(VAR_COLORS[cfg.key]);
    }
  });

  const options = {
    series,
    chart: {
      height: 380,
      type: 'line',
      background: 'transparent',
      foreColor: '#94a3b8',
      toolbar: { show: true },
      zoom: { enabled: true }
    },
    colors,
    stroke: {
      width: series.map(s => s.type === 'line' ? 3 : 0),
      curve: 'smooth'
    },
    fill: { opacity: series.map(s => s.type === 'column' ? 0.65 : 1) },
    grid: { borderColor: 'rgba(255,255,255,0.05)' },
    xaxis: {
      categories: xLabels,
      axisBorder: { show: false },
      axisTicks: { show: false },
      labels: { rotate: scaleSelect.value === 'daily' ? -45 : 0, style: { fontSize: '11px' } }
    },
    yaxis: {
      title: { text: 'Water flux (mm)', style: { color: '#94a3b8', fontWeight: 500 } },
      labels: { formatter: val => parseFloat(val).toFixed(1) }
    },
    tooltip: {
      theme: 'dark',
      shared: true,
      intersect: false,
      y: { formatter: val => `${val} mm` }
    },
    legend: { position: 'top', horizontalAlign: 'center', fontSize: '12px' }
  };

  if (mainChart) mainChart.destroy();
  mainChart = new ApexCharts(document.getElementById('main-budget-chart'), options);
  mainChart.render();
}

// ─── Chart 2: Soil Moisture & Aquifer Storage ─────────────────────────────────
function renderStorageChart() {
  const xLabels = getXAxisLabels(apiData);

  const series = [
    { name: 'Soil Water Storage', data: apiData.map(r => parseFloat(r.SW_ENDmm).toFixed(2)) },
    { name: 'Shallow Aquifer Storage', data: apiData.map(r => parseFloat(r.SA_STmm).toFixed(2)) },
    { name: 'Deep Aquifer Storage', data: apiData.map(r => parseFloat(r.DA_STmm).toFixed(2)) }
  ];

  const options = {
    series,
    chart: { height: 350, type: 'line', background: 'transparent', foreColor: '#94a3b8', toolbar: { show: false } },
    colors: [VAR_COLORS.SW_ENDmm, VAR_COLORS.SA_STmm, VAR_COLORS.DA_STmm],
    stroke: { width: 3, curve: 'smooth' },
    grid: { borderColor: 'rgba(255,255,255,0.05)' },
    xaxis: {
      categories: xLabels,
      axisBorder: { show: false },
      axisTicks: { show: false },
      labels: { style: { fontSize: '11px' } }
    },
    yaxis: {
      title: { text: 'Storage (mm)', style: { color: '#94a3b8' } },
      labels: { formatter: val => parseFloat(val).toFixed(1) }
    },
    tooltip: { theme: 'dark', y: { formatter: val => `${val} mm` } },
    legend: { position: 'top', fontSize: '12px' }
  };

  if (storageChart) storageChart.destroy();
  storageChart = new ApexCharts(document.getElementById('storage-chart'), options);
  storageChart.render();
}

// ─── Chart 3: Permanent Seasonal Climatology ─────────────────────────────────
function renderClimatologyChart(climatologyData) {
  const series = [
    { name: 'Precipitation', type: 'column', data: climatologyData.map(r => r.PRECIPmm.toFixed(1)) },
    { name: 'Irrigation', type: 'column', data: climatologyData.map(r => r.IRRmm.toFixed(1)) },
    { name: 'Evapotranspiration (ET)', type: 'line', data: climatologyData.map(r => r.ETmm.toFixed(1)) },
    { name: 'Surface Runoff', type: 'line', data: climatologyData.map(r => r.SURQ_GENmm.toFixed(1)) }
  ];

  const options = {
    series,
    chart: { height: 350, type: 'line', background: 'transparent', foreColor: '#94a3b8', toolbar: { show: false } },
    colors: [VAR_COLORS.PRECIPmm, VAR_COLORS.IRRmm, VAR_COLORS.ETmm, VAR_COLORS.SURQ_GENmm],
    stroke: { width: [0, 0, 3, 3], curve: 'smooth' },
    fill: { opacity: [0.65, 0.65, 1, 1] },
    grid: { borderColor: 'rgba(255,255,255,0.05)' },
    xaxis: { categories: MONTH_NAMES, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: {
      title: { text: 'Avg monthly flux (mm)', style: { color: '#94a3b8' } }
    },
    tooltip: { theme: 'dark', shared: true, intersect: false, y: { formatter: val => `${val} mm` } },
    legend: { position: 'top', fontSize: '12px' }
  };

  if (climatologyChart) climatologyChart.destroy();
  climatologyChart = new ApexCharts(document.getElementById('climatology-chart'), options);
  climatologyChart.render();
}

// ─── Toggle chart visibility based on checkbox states ────────────────────────
function updateChartsVisibility() {
  renderMainBudgetChart();
}

// ─── Render Data Table Preview ────────────────────────────────────────────────
function renderDataTable() {
  if (!apiData || apiData.length === 0) return;

  const skip = ['LULC', 'HRU', 'GIS', 'SUB', 'MGT'];
  const headers = Object.keys(apiData[0]).filter(k => !skip.includes(k));

  tableHeadersRow.innerHTML = headers.map(h => `<th>${h}</th>`).join('');

  const displayLimit = Math.min(apiData.length, 250);
  let bodyHtml = '';
  for (let idx = 0; idx < displayLimit; idx++) {
    const row = apiData[idx];
    bodyHtml += '<tr>' + headers.map(h => {
      let val = row[h];
      if (typeof val === 'number' && !Number.isInteger(val)) val = val.toFixed(3);
      if (h === 'Month') val = MONTH_NAMES[(val || 1) - 1];
      return `<td>${val}</td>`;
    }).join('') + '</tr>';
  }
  tableBody.innerHTML = bodyHtml;
}

// ─── Export CSV Download ──────────────────────────────────────────────────────
function exportToCSV() {
  if (!apiData || apiData.length === 0) return;

  const headers = Object.keys(apiData[0]);
  let csv = "data:text/csv;charset=utf-8,";
  csv += headers.join(",") + "\r\n";
  apiData.forEach(row => { csv += headers.map(h => row[h]).join(",") + "\r\n"; });

  const link = document.createElement("a");
  link.setAttribute("href", encodeURI(csv));
  link.setAttribute("download", `SWAT_HRU_${currentHRU}_${scaleSelect.value}_yr${yearSelect.value || 'all'}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ─── Toast Notification Helper ────────────────────────────────────────────────
function showToast(message, type = 'success') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = `
      position: fixed; bottom: 28px; right: 28px;
      display: flex; flex-direction: column; gap: 10px;
      z-index: 9999; pointer-events: none;`;
    document.body.appendChild(container);
  }

  const colorMap = {
    success: 'var(--recharge-color)',
    error: 'var(--et-color)',
    info: 'var(--precip-color)',
    warning: 'var(--latq-color)'
  };

  const toast = document.createElement('div');
  toast.style.cssText = `
    background: rgba(12, 10, 26, 0.97);
    border: 1px solid rgba(255,255,255,0.08);
    border-left: 4px solid ${colorMap[type] || colorMap.success};
    color: white;
    padding: 13px 20px;
    border-radius: 12px;
    font-size: 0.88rem;
    box-shadow: 0 10px 30px rgba(0,0,0,0.6);
    backdrop-filter: blur(10px);
    transform: translateY(20px);
    opacity: 0;
    transition: all 0.3s cubic-bezier(0.4,0,0.2,1);
    pointer-events: auto;
    max-width: 340px;
    font-family: 'Outfit', sans-serif;`;
  toast.innerText = message;
  container.appendChild(toast);

  setTimeout(() => { toast.style.transform = 'translateY(0)'; toast.style.opacity = '1'; }, 10);
  setTimeout(() => {
    toast.style.transform = 'translateY(20px)';
    toast.style.opacity = '0';
    setTimeout(() => container.removeChild(toast), 300);
  }, 4000);
}

// ─── Navigation Tabs & Spatial Visualizer Map ─────────────────────────────────
window.switchTab = function(tabId) {
  // Update buttons active class
  document.getElementById('tab-btn-hru').classList.toggle('active', tabId === 'hru');
  document.getElementById('tab-btn-map').classList.toggle('active', tabId === 'map');
  
  // Toggle tab contents visibility
  document.getElementById('tab-hru').classList.toggle('active', tabId === 'hru');
  document.getElementById('tab-map').classList.toggle('active', tabId === 'map');
  
  // Initialize map on first visit, or invalidate size to redraw correctly
  if (tabId === 'map') {
    if (!map) {
      initMap();
    } else {
      setTimeout(() => {
        map.invalidateSize();
      }, 100);
    }
  }
};

async function initMap() {
  const mapContainer = document.getElementById('subbasin-map');
  if (!mapContainer) return;
  
  // Initialize map focused on a default position
  map = L.map('subbasin-map').setView([0, 0], 2);
  
  // Base tile layer matching OpenStreetMap standard
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
  }).addTo(map);
  
  // Load spatial data from backend
  await loadMapData();
  
  // Setup listener for variable dropdown change
  const varSelect = document.getElementById('map-var-select');
  if (varSelect) {
    varSelect.addEventListener('change', () => {
      updateChoropleth();
    });
  }
}

async function loadMapData() {
  const loadingOverlay = document.getElementById('map-loading');
  if (loadingOverlay) loadingOverlay.style.display = 'flex';
  
  try {
    const response = await fetch('/api/subbasins');
    const geojson = await response.json();
    
    if (!geojson || !geojson.features || geojson.features.length === 0) {
      showToast('No subbasin map features found', 'warning');
      return;
    }
    
    subbasinsGeoJSON = geojson;
    
    // Add dynamic DBF shapefile fields to dropdown
    populateDynamicFields(geojson.features[0].properties);
    
    // Redraw map layers
    updateChoropleth();
    
    // Fit map bounds to the loaded subbasin shapefile boundary
    if (geojsonLayer) {
      map.fitBounds(geojsonLayer.getBounds());
    }
  } catch (err) {
    console.error('Error loading subbasin map data:', err);
    showToast('Failed to load subbasin map: ' + err.message, 'error');
  } finally {
    if (loadingOverlay) loadingOverlay.style.display = 'none';
  }
}

function populateDynamicFields(properties) {
  const varSelect = document.getElementById('map-var-select');
  if (!varSelect) return;
  
  const currentValue = varSelect.value;
  const presets = ['SWAT_IRRmm', 'SWAT_PRECIPmm', 'SWAT_ETmm', 'SWAT_SURQ_GENmm', 'SWAT_WYLDmm'];
  
  // Remove existing dynamic options
  const optionsToRemove = [];
  for (let i = 0; i < varSelect.options.length; i++) {
    const opt = varSelect.options[i];
    if (!presets.includes(opt.value)) {
      optionsToRemove.push(opt);
    }
  }
  optionsToRemove.forEach(opt => {
    varSelect.remove(opt.index);
  });
  
  // Append new numeric fields from DBF
  for (const [key, val] of Object.entries(properties)) {
    const isNum = typeof val === 'number' || (typeof val === 'string' && val.trim() !== '' && !isNaN(val));
    if (isNum && !key.startsWith('_') && !presets.includes(key)) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.innerText = `${key} (DBF Attribute)`;
      varSelect.appendChild(opt);
    }
  }
  
  // Restore value if available
  if ([...varSelect.options].some(o => o.value === currentValue)) {
    varSelect.value = currentValue;
  }
}

function getColor(value, min, max) {
  if (max === min) return '#8b5cf6'; // Violet glow fallback
  
  // Normalize value between 0 and 1
  const t = Math.min(Math.max((value - min) / (max - min), 0), 1);
  
  // Multi-stop color interpolation (Deep Blue -> Sky Blue -> Green -> Yellow -> Orange -> Red)
  const stops = [
    { pos: 0.0, r: 30, g: 58, b: 138 },   // Deep Blue
    { pos: 0.2, r: 14, g: 165, b: 233 },  // Sky Blue
    { pos: 0.4, r: 16, g: 185, b: 129 },  // Green
    { pos: 0.6, r: 250, g: 204, b: 21 },  // Yellow
    { pos: 0.8, r: 249, g: 115, b: 22 },  // Orange
    { pos: 1.0, r: 239, g: 68, b: 68 }    // Red
  ];
  
  let start = stops[0];
  let end = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (t >= stops[i].pos && t <= stops[i+1].pos) {
      start = stops[i];
      end = stops[i+1];
      break;
    }
  }
  
  const range = end.pos - start.pos;
  const factor = range > 0 ? (t - start.pos) / range : 0;
  
  const r = Math.round(start.r + factor * (end.r - start.r));
  const g = Math.round(start.g + factor * (end.g - start.g));
  const b = Math.round(start.b + factor * (end.b - start.b));
  
  return `rgb(${r},${g},${b})`;
}

function updateChoropleth() {
  if (!subbasinsGeoJSON) return;
  
  const varSelect = document.getElementById('map-var-select');
  if (!varSelect) return;
  const selectedVar = varSelect.value;
  
  // Extract values to compute min/max
  const values = subbasinsGeoJSON.features.map(f => parseFloat(f.properties[selectedVar]) || 0);
  const minVal = values.length > 0 ? Math.min(...values) : 0;
  const maxVal = values.length > 0 ? Math.max(...values) : 100;
  
  // Update legend UI labels
  const legendMin = document.getElementById('legend-min');
  const legendMax = document.getElementById('legend-max');
  if (legendMin && legendMax) {
    legendMin.innerText = `Min: ${minVal.toFixed(1)}`;
    legendMax.innerText = `Max: ${maxVal.toFixed(1)}`;
  }
  
  if (geojsonLayer) {
    map.removeLayer(geojsonLayer);
  }
  
  geojsonLayer = L.geoJSON(subbasinsGeoJSON, {
    style: (feature) => {
      const val = parseFloat(feature.properties[selectedVar]) || 0;
      return {
        fillColor: getColor(val, minVal, maxVal),
        weight: 1.5,
        opacity: 1,
        color: 'rgba(255, 255, 255, 0.25)',
        fillOpacity: 0.65,
        className: 'subbasin-polygon'
      };
    },
    onEachFeature: (feature, layer) => {
      layer.on({
        mouseover: (e) => {
          const poly = e.target;
          poly.setStyle({
            weight: 3,
            color: 'rgba(255, 255, 255, 0.75)',
            fillOpacity: 0.85
          });
          if (!L.Browser.ie && !L.Browser.opera && !L.Browser.edge) {
            poly.bringToFront();
          }
          updateDetailsPanel(feature.properties, selectedVar);
        },
        mouseout: (e) => {
          geojsonLayer.resetStyle(e.target);
        },
        click: (e) => {
          map.fitBounds(e.target.getBounds());
          updateDetailsPanel(feature.properties, selectedVar, true);
        }
      });
    }
  }).addTo(map);
}

function updateDetailsPanel(properties, activeVar, isLocked = false) {
  if (isLocked) {
    detailsLocked = true;
  } else if (detailsLocked) {
    return; // ignore hover when locked to a selected subbasin
  }
  
  const container = document.getElementById('subbasin-details-content');
  if (!container) return;
  
  const staticKeys = [];
  const swatKeys = [];
  
  for (const key of Object.keys(properties)) {
    if (key.startsWith('_')) continue;
    if (key.startsWith('SWAT_')) {
      swatKeys.push(key);
    } else {
      staticKeys.push(key);
    }
  }
  
  let html = '';
  
  const subIdField = properties._sub_id_field || 'Subbasin';
  const subIdVal = properties._sub_id !== undefined ? properties._sub_id : properties[subIdField];
  
  html += `
    <div class="detail-row" style="border-bottom: 2px solid var(--primary); padding-bottom: 8px; margin-bottom: 12px;">
      <span class="detail-label" style="font-weight:700; color:#fff;">Subbasin ID</span>
      <span class="detail-value" style="font-size:1.15rem; color:var(--primary); font-weight:800;">${subIdVal}</span>
    </div>
  `;
  
  if (swatKeys.length > 0) {
    html += `<h4 class="panel-subtitle" style="font-size:0.9rem; margin-top:10px; border-left-color:var(--accent);">SWAT Simulation Averages</h4>`;
    swatKeys.forEach(k => {
      const cleanName = k.replace('SWAT_', '').replace('mm', ' [mm/yr]');
      const val = parseFloat(properties[k]) || 0;
      const isActive = k === activeVar;
      const activeStyle = isActive ? 'style="color:var(--accent); font-weight:700;"' : '';
      
      html += `
        <div class="detail-row" ${isActive ? 'style="background:rgba(14,165,233,0.1); border-radius:6px; padding: 4px 6px;"' : ''}>
          <span class="detail-label" ${activeStyle}>${cleanName}</span>
          <span class="detail-value swat-val" ${isActive ? 'style="color:#fff;"' : ''}>${val.toFixed(2)}</span>
        </div>
      `;
    });
  }
  
  if (staticKeys.length > 0) {
    html += `<h4 class="panel-subtitle" style="font-size:0.9rem; margin-top:15px; border-left-color:var(--recharge-color);">Shapefile DBF Attributes</h4>`;
    staticKeys.forEach(k => {
      let val = properties[k];
      if (typeof val === 'number' && !Number.isInteger(val)) {
        val = val.toFixed(4);
      }
      const isActive = k === activeVar;
      const activeStyle = isActive ? 'style="color:var(--recharge-color); font-weight:700;"' : '';
      
      html += `
        <div class="detail-row" ${isActive ? 'style="background:rgba(16,185,129,0.1); border-radius:6px; padding: 4px 6px;"' : ''}>
          <span class="detail-label" ${activeStyle}>${k}</span>
          <span class="detail-value" style="color:var(--text-primary);">${val}</span>
        </div>
      `;
    });
  }
  
  if (isLocked) {
    html += `
      <button class="btn-action" style="margin-top:15px; width: 100%; padding: 8px 12px; font-size:0.8rem; background:rgba(255,255,255,0.05); border: 1px solid var(--panel-border); border-radius: 8px;" onclick="unlockDetails()">
        Clear Pin Selection
      </button>
    `;
  }
  
  container.innerHTML = html;
}

window.unlockDetails = function() {
  detailsLocked = false;
  const container = document.getElementById('subbasin-details-content');
  if (container) {
    container.innerHTML = `<div class="no-selection-msg">Hover or click a subbasin on the map to view detailed records and simulated hydrologic averages.</div>`;
  }
};

