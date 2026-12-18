const COPIED_STYLES = [
  'box-sizing',
  'width',
  'padding',
  'border-width',
  'border-style',
  'font',
  'letter-spacing',
  'line-height',
  'tab-size',
  'text-indent',
] as const;

// A textarea does not expose the position of its characters: measure it in an invisible copy of the textarea.
export function getCharacterRect(textarea: HTMLTextAreaElement, index: number): DOMRect {
  const styles = getComputedStyle(textarea);
  const mirror = document.createElement('div');
  for (const property of COPIED_STYLES) mirror.style.setProperty(property, styles.getPropertyValue(property));
  Object.assign(mirror.style, {
    position: 'absolute',
    top: '0',
    left: '0',
    visibility: 'hidden',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  });

  const marker = document.createElement('span');
  marker.textContent = textarea.value.slice(index) || '.';
  mirror.append(textarea.value.slice(0, index), marker);
  document.body.append(mirror);

  const mirrorRect = mirror.getBoundingClientRect();
  const [markerRect] = marker.getClientRects();
  const textareaRect = textarea.getBoundingClientRect();
  mirror.remove();

  return new DOMRect(
    textareaRect.left + markerRect.left - mirrorRect.left - textarea.scrollLeft,
    textareaRect.top + markerRect.top - mirrorRect.top - textarea.scrollTop,
    0,
    markerRect.height,
  );
}
