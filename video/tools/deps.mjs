// Keep these tools independent of any app or neighboring checkout.
import { existsSync } from 'node:fs'
for (const name of ['playwright', 'kokoro-js', '@ffmpeg-installer/ffmpeg']) {
  if (!existsSync(new URL('./node_modules/' + name + '/package.json', import.meta.url))) {
    throw new Error('Install the recorder dependencies with ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --prefix video/tools')
  }
}
export const { chromium } = await import('playwright')
export const { default: ffmpeg } = await import('@ffmpeg-installer/ffmpeg')
export const loadNarrator = () => import('kokoro-js')
