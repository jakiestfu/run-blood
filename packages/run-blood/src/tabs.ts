// Only fade edges that conceal more files. Measure again when a font loads or the pane resizes.
export function scrollTabs(strip: HTMLElement) {
  function fade() {
    const left = strip.scrollLeft > 1;
    const right = strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 1;
    strip.style.maskImage = !left && !right ? "" : `linear-gradient(to right,
      ${left ? "transparent, black 20px" : "black"}, ${right ? "black calc(100% - 20px), transparent" : "black"})`;
  }

  function reveal(tab: HTMLElement) {
    const { left, right } = strip.getBoundingClientRect();
    const rect = tab.getBoundingClientRect();
    if (rect.left < left + 20) strip.scrollLeft += rect.left - left - 20;
    else if (rect.right > right - 20) strip.scrollLeft += rect.right - right + 20;
    fade();
  }

  const resize = new ResizeObserver(fade);
  resize.observe(strip);
  for (const tab of strip.children) resize.observe(tab);
  strip.onscroll = fade;
  fade();
  return { reveal, disconnect: () => resize.disconnect() };
}
