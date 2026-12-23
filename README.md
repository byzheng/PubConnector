# PubConnector


**PubConnector** is a Chrome extension designed to streamline research by linking publications from multiple platforms. With PubConnector, you can view publications in [Zotero](https://www.zotero.org) and [TiddlyWiki](https://tiddlywiki.com) directly from your web browser.  

## Motivation  

I have been using [Zotero](https://www.zotero.org/) and [Refnotes](https://kookma.github.io/TW-Refnotes/) in [TiddlyWiki](https://tiddlywiki.com/) to manage my references. However, when searching for and reading new literature online, I often encounter the following challenges:  

- **Keeping track of existing literature**: It's not always easy to remember which references are already stored in [Zotero](https://www.zotero.org/) and [TiddlyWiki](https://tiddlywiki.com/).  
- **Cross-platform searching**: Searching for the same literature across platforms like [Scopus](https://www.scopus.com/) and [Google Scholar](https://scholar.google.com/) can be tedious.  
- **Linking back to TiddlyWiki**: Navigating back to specific notes or tiddlers in [TiddlyWiki](https://tiddlywiki.com/) is not always straightforward.  

This Chrome extension is designed to address these issues, streamlining the research process and improving efficiency.  

## Features:  
- Access your [Zotero](https://www.zotero.org) items and open associated PDF files.  
- Navigate to specific [TiddlyWiki](https://tiddlywiki.com) tiddlers for organized research notes.  
- Link to scholarly resources, including [Scopus](https://www.scopus.com), [Google Scholar](https://scholar.google.com), [OpenAlex](https://openalex.org), publishers, and more.
- Send image to Tiddlywki


## Prerequisites  

Before using **PubConnector**, ensure that your TiddlyWiki and Zotero are properly configured to support integration with the extension. 

### TiddlyWiki  

1. **Run TiddlyWiki in Node.js Mode**:  
   - **PubConnector** uses the TiddlyWiki [WebAPI](https://tiddlywiki.com/static/WebServer%2520API.html) to access publications stored in TiddlyWiki.  
   - Install [Node.js](https://nodejs.org/) if it is not already installed.  
   - Set up TiddlyWiki in Node.js mode by following the [official guide](https://tiddlywiki.com/#Installing%20TiddlyWiki%20on%20Node.js).  

2. **Install the TW-Literature Plugin**:  
   - Install the [TW-Literature](https://github.com/byzheng/TW-Literature) plugin, a small TiddlyWiki extension that allows opening tiddlers from other tabs in the web browser.  
   - Follow the instructions provided in the [TW-Literature repository](https://github.com/byzheng/tw-literature) to install the plugin.  

3. **Data Structure**  
   **PubConnector** utilizes information stored in TiddlyWiki to render on web pages:

   - Tiddlers with the tag `Colleague` are used for researcher information, including fields like `scopus`, `orcid`, and `google-scholar` for profile links on [Scopus](https://www.scopus.com), [ORCID](https://orcid.org/), and [Google Scholar](https://scholar.google.com).
   
   - Tiddlers with the tag `bibtex-entry` (imported via [Refnotes](https://kookma.github.io/TW-Refnotes/)) are used for publications, including fields like:  
     - `scopus-eid` for the Scopus identifier,  
     - `scholar-cid` and `scholar-cites` for the Google Scholar identifier (which might not always be accurate).  
     
     These fields can be programmatically retrieved using [R scripts](https://rpubconnector.bangyou.me/).

### Zotero  

1. **Enable Third-Party API Access**:  
   - Open Zotero and go to **Settings > Advanced.  
   - Enable `Allow other application on this computer to communicate with Zotero`.  

2. **Optional Zotero Connector save**:
   - In PubConnector options, enter the extension ID of a Zotero Connector that accepts external `save` requests.
   - The connector must allow external messages from PubConnector. On a publisher page, PubConnector first checks for an existing Zotero item by DOI. If none exists, it waits for the connector to save the page and checks again before importing into TiddlyWiki. A failed or partial save stops the import; attachment failures are logged in the page console.
   - Leave the ID empty to keep the existing behavior of importing an item already in Zotero. Refresh the page after changing the option.

3. **Optional SingleFile capture**:
   - Enter the SingleFile extension ID in PubConnector options and approve PubConnector in SingleFile's external capture API when prompted.
   - After importing a publication, PubConnector captures the original tab and uploads its HTML to `/literature/upload-html` on the configured TiddlyWiki Host. This requires the TW-PubConnector upload route. Switching tabs is safe, but do not navigate away from or close the original tab until the save finishes.

After completing these prerequisites, **PubConnector** will be ready to link your references across TiddlyWiki, Zotero, and other platforms.  

### Default tags

In the extension options, **Default Tags** accepts a TiddlyWiki list such as `[[Tag 1]] Tag2`.
It is empty by default. When set, a toggle-tags button appears for existing publications on
publisher and Google Scholar pages. The button adds missing default tags, or removes all default
tags when they are already present. Other tags are preserved. On publisher pages, hover over or
focus the TiddlyWiki icon to reveal a floating button overlapping its bottom-right corner.
On touch devices, the small button is always visible.

On a publisher page, the main Save button saves without default tags. Hover over or focus it to
reveal the small tag button, which saves with default tags; on touch devices the small button is
always visible. The save shortcut uses the main button and saves without default tags. Refresh
the page after changing the option.

### Save shortcut

Use `Ctrl+Shift+Y` (`Command+Shift+Y` on macOS) to click the publication save button on the current page. The shortcut works when that button is available. The options page shows the assigned shortcut and opens Chrome's shortcut settings to change it; Chrome may leave a conflicting shortcut unassigned.

When saving a publication, the progress card shows the current Zotero, BibTeX, TiddlyWiki and optional SingleFile steps. Keep the original page open until the result appears. Success details close after 30 seconds or can be dismissed sooner; errors remain until dismissed.

## Connect to scholar websites

**PubConnector** renders a banner at the top right corner of webpages depending on domains. The icons depend on whether TiddlyWiki and Zotero Servers are available.
Hover over the collapsed banner for 150 ms or activate it to expand it, then drag the dotted grip on the left to move it.
Expansion animates over 180 ms unless reduced motion is enabled.
Small actions appear after hovering over their main icon for 150 ms, or immediately on keyboard focus or touch devices.
Banner actions remain visible briefly after the pointer leaves, giving you time to move to them.
The tag, save-with-tags, copy-title, and Zotero PDF actions overlap their main icon's bottom-right corner slightly.

### **Publisher website**

In any pages which can find an **DOI**.

Publisher DOI selectors are loaded from `/literature/doi-selectors` on the configured TiddlyWiki
host. The route must return a successful response with a `selectors` array; if it is unavailable,
the publisher banner cannot detect the DOI.

* A link back to TiddlyWiki and open tiddler with tag `bibtex-entry` by matching **DOI** in field `bibtex-doi`
* A copy icon for the `<<ref2 title>>` reference macro. Hover over or focus it to reveal the smaller copy icon marked **T**, which copies only the TiddlyWiki title. On touch devices, the smaller icon is always visible.
* A link to [Google Scholar](https://scholar.google.com) by searching **DOI**
* A link to [Scopus](https://scopus.com) by
  * opening **eid** if `scopus-eid` is available in TiddlyWiki
  * or by searching **DOI** if `scopus-eid` is not available in TiddlyWiki
* A icon **Reading** if tag `Reading` is in the tiddler 
* A link to open Zotero Item by matching **DOI**
* A small link to open the first PDF file in a Zotero item, revealed by hovering over or focusing the Zotero icon when a PDF is available (always visible on touch devices)
* links above author list back to TiddlyWiki for all tags with tag `Colleague`, `Domain` and `Place`

The **Highlight Tags** filter also highlights the TiddlyWiki banner icon when the publication has
one of the returned tag tiddlers. The collapsed banner is highlighted as well.

On supported publisher pages, hover over or focus a citation or reference entry to reveal links
to the publisher and, when matched, TiddlyWiki. Citation links with a TiddlyWiki match have a
subtle background tint. These links are always visible on touch devices.

<img width="336" alt="image" src="https://github.com/user-attachments/assets/bb964b84-1630-473d-bb99-fc7c8349e600">


### scopus.com

In author profile page with **authorId** in url

* A link back to Tiddlywiki and open tiddler with tag `Colleague` by matching field **authorId** in field `scopus` 
* A link to Google Scholar author profile by looking for field `google-scholar` if available in the tiddler 
* A link to ORCID author profile by looking for field `orcid` if available in the tiddler

<img width="336" alt="image" src="https://github.com/user-attachments/assets/48e6099d-0154-4c42-bd19-bdd0ff5669a2">


In publication page with **eid** in url

* A link back to TiddlyWiki and open tiddler with tag `bibtex-entry` by matching **DOI** in field `scopus-eid`
* A link to [Google Scholar](https://scholar.google.com) by searching **DOI**
* A icon **Reading** if tag `Reading` is in the tiddler 
* A link to open Zotero Item by matching **DOI**
* A link to open first PDF file in a Zotero Item  by matching **DOI**
* links above author list back to TiddlyWiki for all tags with tag `Colleague`, `Domain` and `Place`

In all pages with item lists, e.g. author profile, search, reference and citation, any items with matching **eid** in field `scopus-eid`
will be highlighed with an icon link back to Tiddlywiki. 

<img width="550" alt="image" src="https://github.com/user-attachments/assets/6888a334-c55e-4454-8206-7d9c21d725aa">

### scholar.google.com

In author profile page with **user** in url,

* A link back to Tiddlywiki and open tiddler with tag `Colleague` by matching field **authorId** in field `scopus` 
* A link to Scopus author profile by looking for field `scopus` if available in the tiddler 
* A link to ORCID author profile by looking for field `orcid` if available in the tiddler

In all pages with item lists, e.g. author profile, search and citation, any items with matching **cid** or **cites** in field `scholar-cid` 
or `scholar-cites`, respetively will be highlighed with an icon link back to Tiddlywiki. 

When **Default Tags** are configured, hover over or focus the TiddlyWiki icon to reveal the
default-tag toggle in its corner.

To distinguish search results whose tiddlers have specific tags, enter a TiddlyWiki filter in
**Highlight Tags**, for example `[[APSIM]taggingtree[]tag[Domain]]`. The filter returns tag
tiddlers; a publication with any of their titles as a tag gets a highlighted TiddlyWiki icon.
The setting is empty by default. Refresh the Scholar page after changing it or its filter results.
This highlight applies to search and citation results, not author profile publication lists.

### openalex.org

On Google Scholar and the OpenAlex works search page, results matching a TiddlyWiki entry have a
subtle left border and a TiddlyWiki icon linking to that entry. A match does not imply a PDF has
been downloaded. On OpenAlex, matching uses the DOI of a `bibtex-entry` tiddler and the icon
appears in the bottom-right corner. Results added or updated as you search are also supported.

## Send image to TiddlyWiki

## Installation

### Install from Source Code (Latest Version)

Follow these steps to install the extension directly from the source code:

1. **Clone the Repository**
   - Use Git to clone the repository:
     ```bash
     git clone https://github.com/byzheng/PubConnector.git
     ```
   - Alternatively, download the repository as a `.zip` file from the [main branch](https://github.com/byzheng/PubConnector) and extract it.

2. **Open Chrome Extensions Page**
   - In Chrome, navigate to `chrome://extensions/`.

3. **Enable Developer Mode**
   - Toggle the **Developer mode** switch in the top-right corner of the page.

4. **Load the Extension**
   - Click **Load unpacked**.
   - In the file dialog, select the folder containing the extension’s source code (the folder with `manifest.json`).

5. **Use the Extension**
   - The extension will now be installed and ready to use.
   - Any updates you make to the source code will automatically reflect after refreshing the browser (if necessary).

---

If you encounter any issues, feel free to report them in the [Issues](https://github.com/byzheng/PubConnector/issues) section.


## Contributing

Contributions are welcome! Please submit a pull request or raise an issue if you have ideas for improvements or bug fixes.

## License

This project is licensed under the [MIT License](LICENSE).


## Third-Party Resources and Licenses

### Icons

The icons used in this project are stored in the `/images` folder. Please refer to the [LICENSES.md](images/LICENSES.md) file in the `/images` folder for detailed licensing information about the third-party icons used in this project.
