# BigQuery Release Pulse ⚡

BigQuery Release Pulse is a premium, real-time analytics dashboard built with **Python Flask** and **plain vanilla HTML, CSS, and JavaScript**. It fetches, parses, groups, and structures the Google Cloud BigQuery Release Notes feed, offering a responsive interface with advanced filtering, searching, and native sharing to X (Twitter).

---

## 🚀 Key Features

*   **Custom Atom Feed Parser**: Automatically parses the Google Cloud BigQuery RSS/Atom XML feed and splits grouped release entries into individual update cards categorized by type (**Features**, **Issues**, **Changes**, and **Deprecations**).
*   **Direct X (Twitter) Sharing**: Single-click sharing that formats the release note text, automatically truncates content to comply with character limits, adds hashtags (`#BigQuery #GoogleCloud`), and appends the direct anchor link.
*   **Sleek Glassmorphic Dark UI**: Translucent, glowing elements, neon color-coded badges, skeleton loading states, and smooth hover micro-animations.
*   **Real-time Search & Filtering**: Fast client-side search across update descriptions, types, dates, or tags.
*   **Backend Cache Layer**: Stores fetched feed notes in memory to guarantee instant initial loads, with manual refreshing at any time.

---

## 🛠 Tech Stack

*   **Backend**: Python Flask, `xml.etree.ElementTree` (XML parsing), `urllib`
*   **Frontend**: Plain HTML5, Vanilla CSS (Custom properties, Flexbox/Grid, Animations), Vanilla JavaScript (ES6+ fetch, state rendering)

---

## 📁 File Structure

```
agy-cli-projects/
├── static/
│   ├── css/
│   │   └── style.css       # Core styling & glassmorphic system
│   └── js/
│       └── main.js        # UI controller & Twitter integration
├── templates/
│   └── index.html         # Main dashboard layout
├── app.py                 # Flask server & feed parsing engine
├── requirements.txt       # Python dependencies
└── .gitignore             # Git exclusion rules
```

---

## 💻 Getting Started

### Prerequisites

*   Python 3.10+ installed on your system.

### Setup & Installation

1.  **Clone or navigate to the project folder**:
    ```bash
    cd C:\Users\chaij\Downloads\antigravity\agy-cli-projects
    ```

2.  **Create and activate a virtual environment**:
    ```bash
    # Create the venv
    python -m venv venv

    # Activate on Windows (PowerShell)
    .\venv\Scripts\Activate.ps1
    ```

3.  **Install dependencies**:
    ```bash
    pip install -r requirements.txt
    ```

4.  **Run the application**:
    ```bash
    python app.py
    ```

5.  **Access the Dashboard**:
    Open your browser and navigate to **[http://127.0.0.1:5000](http://127.0.0.1:5000)**.

---

## 📜 License

This project is licensed under the MIT License - see the LICENSE file for details.
