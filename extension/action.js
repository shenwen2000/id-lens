'use strict';
// The toolbar button is a local scratchpad. Only the DevTools panel sees requests.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('panel.html') });
});
