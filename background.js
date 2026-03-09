/**
 * Comment Picker IG - Background Service Worker
 * Handles side panel and tab pop-out actions.
 */

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "openSidePanel") {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.sidePanel.open({ tabId: tabs[0].id });
        sendResponse({ ok: true });
      }
    });
    return true;
  }

  if (message.action === "openTab") {
    const url = chrome.runtime.getURL("popup/popup.html");
    chrome.tabs.create({ url });
    sendResponse({ ok: true });
    return true;
  }
});
