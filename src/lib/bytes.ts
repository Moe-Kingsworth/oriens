/** Read a Blob's bytes, falling back to FileReader where Blob.arrayBuffer is unavailable. */
export function readBlobArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file data.'));
    reader.readAsArrayBuffer(blob);
  });
}
