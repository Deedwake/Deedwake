export function updateLiveText(region: Pick<Node, 'textContent'>, value: string): void {
  if (region.textContent !== value) region.textContent = value;
}
