const maskSize = 128;
let masks;

export function recolorPixels(pixels, width, height, packedMask, neutral, tint) {
  for (let y = 0; y < height; y++) {
    const maskRow = Math.floor(y * maskSize / height) * maskSize;
    for (let x = 0; x < width; x++) {
      const bit = maskRow + Math.floor(x * maskSize / width);
      if (!(packedMask.charCodeAt(bit >> 3) & (128 >> (bit & 7)))) continue;
      const at = (y * width + x) * 4;
      const brightness = pixels[at] * .299 + pixels[at + 1] * .587 + pixels[at + 2] * .114;
      const detail = (brightness - neutral) * (brightness < neutral ? .95 : .72);
      for (let channel = 0; channel < 3; channel++) pixels[at + channel] = tint[channel] + detail;
    }
  }
}

export async function paintVariant(image, canvas, asset, color) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return;
  masks ||= import("/variant-masks.js").then(module => module.default);
  const [data] = await Promise.all([masks, image.decode()]);
  const entry = data[asset];
  if (!entry || !image.isConnected || !canvas.isConnected) return;
  const [reference, encoded] = entry;
  const tint = color.slice(1).match(/../g).map(value => Number.parseInt(value, 16));
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return;
  context.drawImage(image, 0, 0);
  const frame = context.getImageData(0, 0, canvas.width, canvas.height);
  recolorPixels(frame.data, canvas.width, canvas.height, atob(encoded), reference, tint);
  context.putImageData(frame, 0, 0);
  canvas.classList.add("is-colored");
}
