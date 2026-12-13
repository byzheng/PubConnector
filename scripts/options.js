// Saves options to chrome.storage
const defaultConfig = { 
  tiddlywikihost: 'http://localhost:8080',
  zoterohost: 'http://localhost:23119/api/',
  zoteroconnectorid: '',
  singlefileid: '',
  highlighttags: '',
  defaulttags: ''
};
const saveOptions = () => {
  const tiddlywikihost = document.getElementById('tiddlywikihost').value;
  const zoterohost = document.getElementById('zoterohost').value;
  const zoteroconnectorid = document.getElementById('zoteroconnectorid').value.trim();
  const singlefileid = document.getElementById('singlefileid').value;
  const highlighttags = document.getElementById('highlighttags').value;
  const defaulttags = document.getElementById('defaulttags').value;

  chrome.storage.sync.set(
    { 
      tiddlywikihost: tiddlywikihost,
      zoterohost: zoterohost,
      zoteroconnectorid: zoteroconnectorid,
      singlefileid: singlefileid,
      highlighttags: highlighttags,
      defaulttags: defaulttags
    },
    () => {
      // Update status to let user know options were saved.
      const status = document.getElementById('status');
      status.textContent = 'Options saved.';
      setTimeout(() => {
        status.textContent = '';
      }, 750);
    }
  );
};

// Restores select box and checkbox state using the preferences
// stored in chrome.storage.
const restoreOptions = () => {
  chrome.storage.sync.get(
    { ...defaultConfig, highlighttags: null, scholarhighlighttags: '' },
    (items) => {
      document.getElementById('tiddlywikihost').value = items.tiddlywikihost;
      document.getElementById('zoterohost').value = items.zoterohost;
      document.getElementById('zoteroconnectorid').value = items.zoteroconnectorid;
      document.getElementById('singlefileid').value = items.singlefileid;
      document.getElementById('highlighttags').value = items.highlighttags === null ? items.scholarhighlighttags : items.highlighttags;
      document.getElementById('defaulttags').value = items.defaulttags;
    }
  );
};

const resetOptions = () => {
  document.getElementById('tiddlywikihost').value = defaultConfig.tiddlywikihost;
  document.getElementById('zoterohost').value = defaultConfig.zoterohost;
  document.getElementById('zoteroconnectorid').value = defaultConfig.zoteroconnectorid;
  document.getElementById('singlefileid').value = defaultConfig.singlefileid;
  document.getElementById('highlighttags').value = defaultConfig.highlighttags;
  document.getElementById('defaulttags').value = defaultConfig.defaulttags;
  saveOptions();
};

const showShortcut = () => {
  chrome.commands.getAll(commands => {
    const display = document.getElementById('save-shortcut');
    if (chrome.runtime.lastError) {
      display.textContent = 'Could not load shortcut.';
      console.error('Could not load shortcut:', chrome.runtime.lastError.message);
      return;
    }
    const command = commands.find(item => item.name === 'save-publication');
    display.textContent = command?.shortcut || 'Not set';
  });
};

const configureShortcuts = () => {
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }, () => {
    if (chrome.runtime.lastError) {
      console.error('Could not open shortcut settings:', chrome.runtime.lastError.message);
      document.getElementById('save-shortcut').textContent = 'Open chrome://extensions/shortcuts to configure.';
    }
  });
};

document.addEventListener('DOMContentLoaded', () => {
  restoreOptions();
  showShortcut();
});
window.addEventListener('focus', showShortcut);
document.getElementById('save').addEventListener('click', saveOptions);
document.getElementById('reset').addEventListener('click', resetOptions);
document.getElementById('configure-shortcuts').addEventListener('click', configureShortcuts);