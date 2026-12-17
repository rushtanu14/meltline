export const clockLabel = (c: number) => `${c % 12 || 12} ${c < 12 ? 'AM' : 'PM'}`
export const num = (v: number) => Math.round(v).toLocaleString('en-US')
