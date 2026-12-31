export async function api(path, input) {
  let response;
  let data;
  try {
    response = await fetch(`/api/${path}`, input === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input)
    });
    data = await response.json();
  } catch {
    throw new Error('Local backend unavailable. Your input is preserved. Use Run diagnostic to retry.');
  }
  if (!response.ok && !data.errors) throw new Error(data.error || 'Local request failed');
  return data;
}

export function download(data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'botlord-evidence.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
