/** Crops an image to a centred square and shrinks it to 256px JPEG, returned as a data URL. */
export async function compressProfileImage(file: File): Promise<string> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('ছবিটি পড়া যায়নি'))
    }
    img.src = url
  })

  const side = Math.min(image.width, image.height)
  const sx = (image.width - side) / 2
  const sy = (image.height - side) / 2
  const output = 256
  const canvas = document.createElement('canvas')
  canvas.width = output
  canvas.height = output
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('ছবি প্রস্তুত করা যায়নি')
  ctx.drawImage(image, sx, sy, side, side, 0, 0, output, output)
  return canvas.toDataURL('image/jpeg', 0.85)
}
