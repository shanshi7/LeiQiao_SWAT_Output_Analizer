import os
import re
import html
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Cache variables
cached_notes = None
last_fetched = None
CACHE_DURATION_SEC = 3600  # Cache for 1 hour

def clean_html(html_str):
    """Convert HTML snippet to plain text for tweets."""
    if not html_str:
        return ""
    # Replace list items with bullet characters and space
    text = re.sub(r'<li>', '• ', html_str)
    # Replace common structural tags with newlines
    text = re.sub(r'</?(p|h3|ul|li|div|br)>', '\n', text)
    # Remove all other HTML tags
    text = re.sub(r'<[^>]+>', '', text)
    # Replace multiple spaces/newlines with single ones
    text = re.sub(r'[ \t]+', ' ', text)
    text = re.sub(r'\n\s*\n', '\n\n', text)
    # Unescape HTML entities
    text = html.unescape(text)
    return text.strip()

def parse_content_html(content_html, date_str, default_link):
    """Split the HTML content by h3 tags (which Google uses for update types) 
    and yield separate updates."""
    if not content_html:
        return []
        
    pattern = re.compile(r'<h3[^>]*>(.*?)</h3>', re.IGNORECASE)
    parts = pattern.split(content_html)
    
    # If no <h3> tag is found, parts will have length 1
    if len(parts) == 1:
        text_content = parts[0].strip()
        if text_content:
            return [{
                'date': date_str,
                'type': 'General',
                'content': text_content,
                'link': default_link,
                'raw_text': clean_html(text_content)
            }]
        return []
    
    updates = []
    # If there is text before the first <h3>
    first_part = parts[0].strip()
    if first_part:
        updates.append({
            'date': date_str,
            'type': 'General',
            'content': first_part,
            'link': default_link,
            'raw_text': clean_html(first_part)
        })
        
    # Process paired elements (type, content)
    for i in range(1, len(parts), 2):
        update_type = parts[i].strip()
        update_content = parts[i+1].strip() if i+1 < len(parts) else ""
        
        # Build clean text for tweeting
        clean_text = clean_html(update_content)
        
        # Create a unique ID for each update card to make it easy to select/reference
        unique_id = f"{date_str.replace(' ', '_').replace(',', '')}_{update_type}_{i}"
        
        updates.append({
            'id': unique_id,
            'date': date_str,
            'type': update_type,
            'content': update_content,
            'link': default_link,
            'raw_text': clean_text
        })
    return updates

def fetch_and_parse_feed():
    """Fetch release notes from the Google Cloud feeds XML and parse them."""
    global cached_notes, last_fetched
    
    feed_url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    
    # Check if cache is still valid
    now = datetime.now()
    if cached_notes is not None and last_fetched is not None:
        elapsed = (now - last_fetched).total_seconds()
        if elapsed < CACHE_DURATION_SEC:
            return cached_notes, None
            
    try:
        # Fetch RSS feed with a simple user-agent header
        req = urllib.request.Request(
            feed_url, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
        )
        with urllib.request.urlopen(req, timeout=15) as response:
            xml_data = response.read()
            
        # Parse XML (Atom format)
        root = ET.fromstring(xml_data)
        
        # Atom feed namespace
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        all_updates = []
        
        for entry in root.findall('atom:entry', ns):
            title_el = entry.find('atom:title', ns)
            date_str = title_el.text.strip() if title_el is not None else "Unknown Date"
            
            link_el = entry.find('atom:link[@rel="alternate"]', ns)
            link = link_el.attrib['href'] if link_el is not None else "https://cloud.google.com/bigquery/docs/release-notes"
            
            content_el = entry.find('atom:content', ns)
            if content_el is None or content_el.text is None:
                continue
                
            entry_updates = parse_content_html(content_el.text, date_str, link)
            all_updates.extend(entry_updates)
            
        # Update cache
        cached_notes = all_updates
        last_fetched = now
        
        return all_updates, None
        
    except Exception as e:
        # If fetch fails but we have cached data, return cached data and the error as a warning
        if cached_notes is not None:
            return cached_notes, f"Failed to refresh feed: {str(e)}. Displaying cached release notes."
        return [], str(e)

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    global last_fetched
    
    if force_refresh:
        # Reset last_fetched to force update
        last_fetched = None
        
    notes, error = fetch_and_parse_feed()
    
    # Format the last fetched timestamp for UI
    last_updated_str = last_fetched.strftime("%Y-%m-%d %H:%M:%S") if last_fetched else "Never"
    
    return jsonify({
        'success': error is None or len(notes) > 0,
        'notes': notes,
        'error': error,
        'last_updated': last_updated_str
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
