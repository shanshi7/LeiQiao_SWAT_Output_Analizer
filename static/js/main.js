// Global Application State
let releaseNotes = [];
let filteredNotes = [];
let currentFilter = 'all';
let searchQuery = '';

// DOM Elements
const searchInput = document.getElementById('search-input');
const filterChips = document.querySelectorAll('.chip');
const refreshBtn = document.getElementById('refresh-btn');
const statusDot = document.getElementById('status-dot');
const statusText = document.getElementById('status-text');
const lastUpdatedText = document.getElementById('last-updated-text');
const timelineContainer = document.getElementById('timeline-container');

// Stat Elements
const statTotal = document.getElementById('stat-total');
const statFeatures = document.getElementById('stat-features');
const statIssues = document.getElementById('stat-issues');
const statChanges = document.getElementById('stat-changes');

// SVGs for dynamic icons
const SVG_ICONS = {
  copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`,
  check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="icon" style="color: var(--color-feature);"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
  share: `<svg viewBox="0 0 24 24" class="icon"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"></path></svg>`,
  externalLink: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="icon"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>`
};

// Initialization
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  loadReleaseNotes(false);
});

// Event Listeners Setup
function setupEventListeners() {
  // Search Input
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    applyFilterAndSearch();
  });
  
  // Filter Chips
  filterChips.forEach(chip => {
    chip.addEventListener('click', () => {
      filterChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      currentFilter = chip.getAttribute('data-filter');
      applyFilterAndSearch();
    });
  });
  
  // Refresh Button
  refreshBtn.addEventListener('click', () => {
    loadReleaseNotes(true);
  });
}

// Fetch Release Notes from Flask API
async function loadReleaseNotes(forceRefresh = false) {
  setLoadingState(true);
  
  try {
    const url = `/api/release-notes${forceRefresh ? '?refresh=true' : ''}`;
    const response = await fetch(url);
    const data = await response.json();
    
    if (data.success) {
      releaseNotes = data.notes;
      filteredNotes = [...releaseNotes];
      
      // Update UI Header details
      statusDot.className = 'status-dot';
      statusText.innerText = 'Connected';
      lastUpdatedText.innerText = data.last_updated;
      
      if (data.error) {
        // If there was an error parsing but we returned cache, show warning
        statusDot.className = 'status-dot error';
        statusText.innerText = 'Sync Warning';
        showToast(data.error, 'warning');
      } else {
        if (forceRefresh) {
          showToast('Release notes updated successfully!', 'success');
        }
      }
      
      // Render components
      updateStats();
      applyFilterAndSearch();
    } else {
      throw new Error(data.error || 'Failed to fetch release notes.');
    }
  } catch (err) {
    statusDot.className = 'status-dot error';
    statusText.innerText = 'Error';
    showToast(err.message, 'error');
    renderErrorState(err.message);
  } finally {
    setLoadingState(false);
  }
}

// Set UI Loading State
function setLoadingState(isLoading) {
  if (isLoading) {
    refreshBtn.classList.add('loading');
    refreshBtn.disabled = true;
    
    // Update status dot to syncing
    statusDot.className = 'status-dot syncing';
    statusText.innerText = 'Syncing...';
    
    // Render skeleton loaders in timeline
    renderSkeletons();
  } else {
    refreshBtn.classList.remove('loading');
    refreshBtn.disabled = false;
  }
}

// Render skeleton loading cards
function renderSkeletons() {
  timelineContainer.innerHTML = `
    <div class="skeleton-card"></div>
    <div class="skeleton-card"></div>
    <div class="skeleton-card"></div>
  `;
}

// Update Stats Panel
function updateStats() {
  statTotal.innerText = releaseNotes.length;
  
  const counts = { Feature: 0, Issue: 0, Change: 0 };
  
  releaseNotes.forEach(note => {
    const t = note.type;
    if (counts.hasOwnProperty(t)) {
      counts[t]++;
    }
  });
  
  statFeatures.innerText = counts.Feature;
  statIssues.innerText = counts.Issue;
  statChanges.innerText = counts.Change;
}

// Filter and Search logic
function applyFilterAndSearch() {
  filteredNotes = releaseNotes.filter(note => {
    // Apply type filter
    const matchesFilter = currentFilter === 'all' || note.type.toLowerCase() === currentFilter;
    
    // Apply search query
    const matchesSearch = searchQuery === '' || 
      note.type.toLowerCase().includes(searchQuery) ||
      note.date.toLowerCase().includes(searchQuery) ||
      note.raw_text.toLowerCase().includes(searchQuery);
      
    return matchesFilter && matchesSearch;
  });
  
  renderTimeline();
}

// Render timeline grouped by Date
function renderTimeline() {
  if (filteredNotes.length === 0) {
    renderEmptyState();
    return;
  }
  
  // Group by Date
  const groups = {};
  filteredNotes.forEach(note => {
    if (!groups[note.date]) {
      groups[note.date] = [];
    }
    groups[note.date].push(note);
  });
  
  let htmlContent = '';
  
  // Sort dates (Google feed entries are already in reverse chronological order)
  const sortedDates = Object.keys(groups);
  
  sortedDates.forEach(date => {
    const items = groups[date];
    
    htmlContent += `
      <div class="date-group">
        <div class="date-header">
          <span>${date}</span>
          <span class="date-badge">${items.length} ${items.length === 1 ? 'update' : 'updates'}</span>
        </div>
    `;
    
    items.forEach(note => {
      const typeLower = note.type.toLowerCase();
      htmlContent += `
        <div class="update-card ${typeLower}" id="${note.id}">
          <div class="card-top">
            <span class="type-badge">${note.type}</span>
            <div class="card-actions-wrapper">
              <button class="btn-icon tweet" onclick="tweetUpdate('${note.id}')" aria-label="Tweet this update">
                ${SVG_ICONS.share}
                <span class="tooltip-text">Tweet this</span>
              </button>
              <button class="btn-icon copy" onclick="copyUpdate('${note.id}', this)" aria-label="Copy raw text">
                <span class="btn-copy-icon">${SVG_ICONS.copy}</span>
                <span class="tooltip-text">Copy text</span>
              </button>
            </div>
          </div>
          <div class="card-body">
            ${note.content}
          </div>
          <div class="card-footer">
            <span class="card-date">${note.date}</span>
            <a href="${note.link}" target="_blank" class="card-official-link" rel="noopener noreferrer">
              Official docs ${SVG_ICONS.externalLink}
            </a>
          </div>
        </div>
      `;
    });
    
    htmlContent += `</div>`; // Close date-group
  });
  
  timelineContainer.innerHTML = htmlContent;
}

// Render Empty/No results state
function renderEmptyState() {
  timelineContainer.innerHTML = `
    <div class="empty-state">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="11" cy="11" r="8"></circle>
        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
      </svg>
      <h3>No Updates Found</h3>
      <p>Try adjusting your search criteria or filters, or refresh the feed.</p>
    </div>
  `;
}

// Render Error state
function renderErrorState(message) {
  timelineContainer.innerHTML = `
    <div class="empty-state" style="border-color: rgba(239, 68, 68, 0.2)">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="color: var(--color-issue)">
        <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"></polygon>
        <line x1="12" y1="8" x2="12" y2="12"></line>
        <line x1="12" y1="16" x2="12.01" y2="16"></line>
      </svg>
      <h3 style="color: var(--color-issue)">Sync Failed</h3>
      <p>${message}</p>
      <button class="btn-refresh" style="margin: 20px auto 0 auto" onclick="loadReleaseNotes(true)">
        Retry Sync
      </button>
    </div>
  `;
}

// Tweet an Update
window.tweetUpdate = function(noteId) {
  const note = releaseNotes.find(n => n.id === noteId);
  if (!note) return;
  
  // Format Tweet Text
  // Calculate remaining characters:
  // Total: 280
  // Twitter URL shorthand: 23 chars
  // Spaces/formatting/hashtags: `#BigQuery #GoogleCloud` + space + formatting = ~35 chars
  // We have ~220 characters for the content. Let's truncate at 210.
  
  let contentText = note.raw_text;
  const maxContentLen = 210;
  
  if (contentText.length > maxContentLen) {
    contentText = contentText.substring(0, maxContentLen - 3) + '...';
  }
  
  const tweetText = `[${note.type}] BigQuery Update (${note.date}):\n"${contentText}"\n\n#BigQuery #GoogleCloud`;
  
  const tweetUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(note.link)}`;
  
  // Open Tweet Intent in new window
  window.open(tweetUrl, '_blank', 'width=550,height=420,toolbar=0,status=0');
};

// Copy Raw Text to Clipboard
window.copyUpdate = function(noteId, btnEl) {
  const note = releaseNotes.find(n => n.id === noteId);
  if (!note) return;
  
  const textToCopy = `[${note.type}] BigQuery Release Update (${note.date}):\n${note.raw_text}\n\nRead more: ${note.link}`;
  
  navigator.clipboard.writeText(textToCopy)
    .then(() => {
      // Toggle button visual state
      const iconContainer = btnEl.querySelector('.btn-copy-icon');
      const tooltip = btnEl.querySelector('.tooltip-text');
      
      iconContainer.innerHTML = SVG_ICONS.check;
      if (tooltip) tooltip.innerText = 'Copied!';
      
      showToast('Copied update text to clipboard', 'success');
      
      // Reset back after 2 seconds
      setTimeout(() => {
        iconContainer.innerHTML = SVG_ICONS.copy;
        if (tooltip) tooltip.innerText = 'Copy text';
      }, 2000);
    })
    .catch(err => {
      showToast('Failed to copy text', 'error');
    });
};

// Toast Notifications Helper
function showToast(message, type = 'success') {
  // Create toast container if it doesn't exist
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = `
      position: fixed;
      bottom: 24px;
      right: 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      z-index: 9999;
      pointer-events: none;
    `;
    document.body.appendChild(container);
  }
  
  // Create toast element
  const toast = document.createElement('div');
  toast.style.cssText = `
    background: rgba(15, 12, 30, 0.95);
    border: 1px solid rgba(255, 255, 255, 0.1);
    color: white;
    padding: 12px 20px;
    border-radius: 12px;
    font-size: 0.9rem;
    box-shadow: 0 10px 25px rgba(0,0,0,0.5);
    backdrop-filter: blur(10px);
    display: flex;
    align-items: center;
    gap: 10px;
    transform: translateY(20px);
    opacity: 0;
    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
    pointer-events: auto;
  `;
  
  // Add border colors based on type
  if (type === 'success') toast.style.borderLeft = '4px solid var(--color-feature)';
  if (type === 'error') toast.style.borderLeft = '4px solid var(--color-issue)';
  if (type === 'warning') toast.style.borderLeft = '4px solid var(--color-deprecated)';
  
  // Set text
  toast.innerText = message;
  container.appendChild(toast);
  
  // Animate in
  setTimeout(() => {
    toast.style.transform = 'translateY(0)';
    toast.style.opacity = '1';
  }, 10);
  
  // Remove after 3 seconds
  setTimeout(() => {
    toast.style.transform = 'translateY(20px)';
    toast.style.opacity = '0';
    setTimeout(() => {
      container.removeChild(toast);
    }, 300);
  }, 3000);
}
