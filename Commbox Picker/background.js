async function armPickerInTab(tabId) {
  const response = await chrome.tabs.sendMessage(tabId, { type: "ARM_COMMB0X_FILE_PICKER" });
  if (!response?.armed) {
    throw new Error("Commbox file picker content script did not arm.");
  }
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab?.id) return;

  try {
    await armPickerInTab(tab.id);
  } catch (error) {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["content.js"]
    });
    await armPickerInTab(tab.id);
  }
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === "DOWNLOAD_COMMB0X_FILES" || message?.type === "DOWNLOAD_COMMB0X_PDFS") {
    const files = Array.isArray(message.files) ? message.files : [];

    for (const file of files) {
      if (!file?.url || !file?.filename) continue;

      chrome.downloads.download({
        url: file.url,
        filename: file.filename,
        saveAs: false,
        conflictAction: "uniquify"
      });
    }
  }

  if (message?.type === "OPEN_COMMB0X_FILES" || message?.type === "OPEN_COMMB0X_PDFS") {
    const urls = Array.isArray(message.urls) ? message.urls : [];
    for (const url of urls) {
      if (!url) continue;
      chrome.tabs.create({ url, active: false });
    }
  }
});
