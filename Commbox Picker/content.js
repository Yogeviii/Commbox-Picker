(() => {
  if (window.__commboxFilePickerLoaded) return;
  window.__commboxFilePickerLoaded = true;
  window.__commboxPdfPickerLoaded = true;

  let armed = false;
  let overlay = null;

  const EXTENSION_RE = /\.(pdf|jpe?g|png)(?=$|[?#&=;:%/\\-])/i;
  const TEXT_EXTENSION_RE = /(?:^|[\s"'()[\]{}<>])([^\\/:*?"<>|\r\n]*?\.(pdf|jpe?g|png))\b/i;
  const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png"]);
  const IMAGE_ATTRIBUTE_NAMES = [
    "data-full-src",
    "data-fullsrc",
    "data-original",
    "data-large",
    "data-image",
    "data-url",
    "data-src",
    "src"
  ];
  const MEDIA_BOX_ATTRIBUTE_NAMES = [
    "mediabox_src",
    "mediaBox_src",
    "data-mediabox-src",
    "data-mediabox_src",
    "data-media-src",
    "data-preview-src"
  ];

  function showOverlay(text) {
    removeOverlay();
    overlay = document.createElement("div");
    overlay.textContent = text;
    Object.assign(overlay.style, {
      position: "fixed",
      zIndex: "2147483647",
      left: "50%",
      top: "16px",
      transform: "translateX(-50%)",
      background: "#111",
      color: "#fff",
      padding: "10px 14px",
      borderRadius: "10px",
      font: "13px/1.4 Arial, sans-serif",
      boxShadow: "0 6px 22px rgba(0,0,0,.25)",
      pointerEvents: "none"
    });
    document.documentElement.appendChild(overlay);
  }

  function removeOverlay() {
    if (overlay) overlay.remove();
    overlay = null;
  }

  function sanitizeName(value, fallback = "file") {
    return String(value || fallback)
      .trim()
      .replace(/[\\/:*?"<>|]+/g, "-")
      .replace(/\s+/g, " ")
      .slice(0, 120) || fallback;
  }

  function normalizeExtension(value) {
    const extension = String(value || "").toLowerCase();
    return extension === "jpeg" ? "jpg" : extension;
  }

  function safeDecode(value) {
    try {
      return decodeURIComponent(value);
    } catch (error) {
      return value;
    }
  }

  function getTextExtension(value) {
    const match = String(value || "").match(TEXT_EXTENSION_RE);
    return normalizeExtension(match?.[2] || "");
  }

  function getUrlExtension(value) {
    const raw = String(value || "").trim();
    if (!raw || /^(javascript|mailto|tel):/i.test(raw)) return "";

    const dataMatch = raw.match(/^data:image\/(png|jpe?g);/i);
    if (dataMatch) return normalizeExtension(dataMatch[1]);

    try {
      const url = new URL(raw, location.href);
      const decodedPath = safeDecode(`${url.pathname}${url.search}`);
      const match = decodedPath.match(EXTENSION_RE);
      return normalizeExtension(match?.[1] || "");
    } catch (error) {
      return getTextExtension(raw);
    }
  }

  function getFileInfo(urlValue, textValue = "") {
    const extension = getUrlExtension(urlValue) || getTextExtension(textValue);
    if (extension === "pdf") return { type: "pdf", extension: "pdf" };
    if (IMAGE_EXTENSIONS.has(extension)) return { type: "image", extension };
    return null;
  }

  function getFilenameLike(value) {
    const match = String(value || "").trim().match(TEXT_EXTENSION_RE);
    return match?.[1]?.trim() || "";
  }

  function getQueryFilename(url) {
    for (const key of ["filename", "fileName", "name", "download", "file"]) {
      const value = url.searchParams.get(key);
      if (getTextExtension(value)) {
        return String(value).split(/[\\/]/).pop();
      }
    }

    return "";
  }

  function getFilenameFromUrl(urlValue, fallback) {
    const raw = String(urlValue || "").trim();
    if (!raw || /^data:/i.test(raw)) return fallback;

    try {
      const url = new URL(raw, location.href);
      const queryName = getQueryFilename(url);
      if (queryName) return queryName;

      const pathName = safeDecode(url.pathname).split("/").pop();
      return pathName || fallback;
    } catch (error) {
      return fallback;
    }
  }

  function ensureExtension(name, extension) {
    if (getTextExtension(name)) return name;
    return `${name || "file"}.${extension}`;
  }

  function getHref(anchor) {
    const href = anchor?.getAttribute?.("href") || "";
    return href.trim();
  }

  function isUsableUrl(value) {
    const raw = String(value || "").trim();
    return Boolean(raw) && !raw.startsWith("#") && !/^(javascript|mailto|tel):/i.test(raw);
  }

  function getElementText(element) {
    if (!element) return "";

    return [
      element.getAttribute?.("download"),
      element.getAttribute?.("aria-label"),
      element.getAttribute?.("title"),
      element.getAttribute?.("alt"),
      element.textContent
    ].filter(Boolean).join(" ");
  }

  function isFileAnchor(anchor) {
    if (!anchor) return false;
    const href = getHref(anchor);
    return isUsableUrl(href) && Boolean(getFileInfo(href, getElementText(anchor)));
  }

  function fullUrl(value) {
    return new URL(value, location.href).href;
  }

  function countFiles(root) {
    const anchors = [...root.querySelectorAll?.('a[href]') || []].filter(isFileAnchor).length;
    const images = [...root.querySelectorAll?.('img') || []].filter(img => getImageCandidate(img)).length;
    const mediaBoxes = [...root.querySelectorAll?.('[mediabox_src], [data-mediabox-src], [data-mediabox_src], [data-media-src], [data-preview-src]') || []]
      .filter(element => getMediaBoxCandidate(element)).length;
    return anchors + images + mediaBoxes;
  }

  function getConversationRoot(startNode) {
    const start = startNode?.nodeType === Node.ELEMENT_NODE
      ? startNode
      : startNode?.parentElement;

    if (!start) return document.body;

    const exactRoot =
      start.closest('[id^="divWrapperChilds_"]') ||
      start.closest('[id^="objectResponseBox_"]');

    if (exactRoot) return exactRoot;

    const likelyRoot =
      start.closest('.wrapperChildScroll') ||
      start.closest('.WrapperChildsScroll') ||
      start.closest('[class*="WrapperChilds"]') ||
      start.closest('[class*="wrapperChild"]');

    if (likelyRoot) return likelyRoot;

    // Fallback: climb ancestors and choose the closest ancestor containing at least one downloadable file.
    let node = start;
    let lastUseful = start;
    while (node && node !== document.body && node !== document.documentElement) {
      if (countFiles(node) > 0) lastUseful = node;
      node = node.parentElement;
    }

    return lastUseful || document.body;
  }

  function addFile(map, urlValue, info, rawName) {
    if (!isUsableUrl(urlValue) || !info) return;

    let url;
    try {
      url = fullUrl(urlValue);
    } catch (error) {
      return;
    }

    if (map.has(url)) return;

    const fallbackName = `commbox-${info.type}.${info.extension}`;
    const filename = ensureExtension(rawName || getFilenameFromUrl(url, fallbackName), info.extension);
    map.set(url, {
      url,
      type: info.type,
      rawName: sanitizeName(filename, fallbackName)
    });
  }

  function parseSrcset(srcset) {
    return String(srcset || "")
      .split(",")
      .map(part => part.trim().split(/\s+/)[0])
      .filter(Boolean);
  }

  function getImageCandidate(img) {
    if (!img) return null;

    const text = getElementText(img);
    const candidates = [
      ...IMAGE_ATTRIBUTE_NAMES.map(name => img.getAttribute?.(name)),
      img.currentSrc,
      ...parseSrcset(img.getAttribute?.("data-srcset")),
      ...parseSrcset(img.getAttribute?.("srcset"))
    ].filter(Boolean);

    for (const candidate of candidates) {
      const info = getFileInfo(candidate, text);
      if (info?.type === "image") {
        return { url: candidate, info };
      }
    }

    return null;
  }

  function getMediaBoxCandidate(element) {
    if (!element) return null;

    const text = getElementText(element);
    const candidates = MEDIA_BOX_ATTRIBUTE_NAMES
      .map(name => element.getAttribute?.(name))
      .filter(Boolean);

    for (const candidate of candidates) {
      const info = getFileInfo(candidate, text);
      if (info) {
        return { url: candidate, info };
      }
    }

    return null;
  }

  function getElementFilename(element, url, fallback) {
    const names = [
      element.getAttribute?.("download"),
      element.getAttribute?.("title"),
      element.getAttribute?.("aria-label"),
      element.getAttribute?.("alt"),
      element.textContent
    ];

    for (const name of names) {
      const filename = getFilenameLike(name);
      if (filename) return filename;
    }

    return getFilenameFromUrl(url, fallback);
  }

  function collectInlineBackgroundImages(root, map) {
    const elements = [...root.querySelectorAll('[style]')];

    for (const element of elements) {
      const style = element.getAttribute("style") || "";
      if (!/\.(jpe?g|png)\b/i.test(style)) continue;

      const urls = [...style.matchAll(/url\((["']?)(.*?)\1\)/gi)].map(match => match[2]);

      for (const url of urls) {
        const info = getFileInfo(url);
        if (info?.type === "image") {
          addFile(map, url, info, getFilenameFromUrl(url, `commbox-image.${info.extension}`));
        }
      }
    }
  }

  function collectFiles(root) {
    const map = new Map();
    const anchors = [...root.querySelectorAll('a[href]')].filter(isFileAnchor);

    for (const anchor of anchors) {
      const href = getHref(anchor);
      const info = getFileInfo(href, getElementText(anchor));
      if (!info) continue;

      addFile(
        map,
        href,
        info,
        getElementFilename(anchor, href, `commbox-${info.type}.${info.extension}`)
      );
    }

    for (const img of root.querySelectorAll('img')) {
      const candidate = getImageCandidate(img);
      if (!candidate) continue;

      addFile(
        map,
        candidate.url,
        candidate.info,
        getElementFilename(img, candidate.url, `commbox-image.${candidate.info.extension}`)
      );
    }

    for (const element of root.querySelectorAll('[mediabox_src], [data-mediabox-src], [data-mediabox_src], [data-media-src], [data-preview-src]')) {
      const candidate = getMediaBoxCandidate(element);
      if (!candidate) continue;

      addFile(
        map,
        candidate.url,
        candidate.info,
        getElementFilename(element, candidate.url, `commbox-${candidate.info.type}.${candidate.info.extension}`)
      );
    }

    collectInlineBackgroundImages(root, map);

    return [...map.values()];
  }

  function getConversationId(root) {
    const id = root?.id || root?.closest?.('[id]')?.id || "conversation";
    const number = String(id).match(/\d{6,}/)?.[0];
    return sanitizeName(number || id || "conversation");
  }

  function prepareDownloadFiles(files, root) {
    const conversationId = getConversationId(root);
    const stamp = new Date().toISOString().slice(0, 10);

    return files.map((file, index) => {
      const prefix = String(index + 1).padStart(2, "0");
      const name = sanitizeName(file.rawName || `file-${prefix}`);
      return {
        url: file.url,
        filename: `Commbox Files/${conversationId}_${stamp}/${prefix}_${name}`
      };
    });
  }

  function formatFileSummary(files) {
    const pdfCount = files.filter(file => file.type === "pdf").length;
    const imageCount = files.filter(file => file.type === "image").length;
    const parts = [];

    if (pdfCount) parts.push(`${pdfCount} PDF file(s)`);
    if (imageCount) parts.push(`${imageCount} image file(s)`);

    return parts.join(" and ") || "0 files";
  }

  function armPicker() {
    armed = true;
    showOverlay("File picker active: click one file/message in the target conversation. Hold Alt while clicking to open tabs instead of downloading.");
  }

  function disarmPicker() {
    armed = false;
    removeOverlay();
  }

  function handleClick(event) {
    if (!armed) return;

    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    const clickedElement = event.target instanceof Element ? event.target : event.target?.parentElement;
    const clickedFile = clickedElement?.closest?.('a[href]');
    const anchorPoint = isFileAnchor(clickedFile) ? clickedFile : clickedElement;
    const root = getConversationRoot(anchorPoint);
    const files = collectFiles(root);

    disarmPicker();

    if (!files.length) {
      alert("No PDFs or JPG/PNG images found in the selected conversation area.");
      return;
    }

    if (event.altKey) {
      chrome.runtime.sendMessage({
        type: "OPEN_COMMB0X_FILES",
        urls: files.map(file => file.url)
      });
      alert(`Opening ${formatFileSummary(files)} in background tabs.`);
      return;
    }

    const downloadFiles = prepareDownloadFiles(files, root);
    chrome.runtime.sendMessage({
      type: "DOWNLOAD_COMMB0X_FILES",
      files: downloadFiles
    });

    alert(`Downloading ${formatFileSummary(files)} from this conversation.`);
  }

  document.addEventListener("click", handleClick, true);

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "ARM_COMMB0X_FILE_PICKER" || message?.type === "ARM_COMMB0X_PDF_PICKER") {
      armPicker();
      sendResponse?.({ armed: true });
    }
  });
})();
