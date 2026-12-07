export function pairingPage(port: number): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="referrer" content="no-referrer" />
<title>Pair this Studio with Lemon</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
    background: #0f1115; color: #e8e8e8; font: 15px/1.5 system-ui, sans-serif; }
  main { width: min(420px, calc(100vw - 32px)); padding: 28px; border-radius: 12px;
    background: #171a21; border: 1px solid #2a2f3a; }
  h1 { font-size: 17px; margin: 0 0 4px; }
  p { color: #9aa3b2; margin: 0 0 20px; }
  label { display: block; font-size: 12px; text-transform: uppercase; letter-spacing: .06em;
    color: #9aa3b2; margin-bottom: 6px; }
  input { width: 100%; padding: 11px 12px; border-radius: 8px; border: 1px solid #333a48;
    background: #0f1115; color: #e8e8e8; font: 600 17px ui-monospace, monospace;
    letter-spacing: .12em; text-transform: uppercase; }
  button { width: 100%; margin-top: 16px; padding: 11px; border: 0; border-radius: 8px;
    background: #4f7cff; color: white; font: 600 15px system-ui, sans-serif; cursor: pointer; }
  button:disabled { opacity: .5; cursor: default; }
  .status { margin-top: 14px; font-size: 13px; min-height: 20px; color: #9aa3b2; }
  .ok { color: #3fb27f; }
  .bad { color: #e06464; }
  .who { font: 12px ui-monospace, monospace; color: #6f7889; margin-top: 18px; }
</style>
</head>
<body>
<main>
  <h1>Pair this Studio with Lemon</h1>
  <p>Lemon asked to test the game open in your Roblox Studio. Paste the code from Discord and allow it.</p>
  <label for="code">Pairing code</label>
  <input id="code" autocomplete="one-time-code" maxlength="9" placeholder="ABCD-EFGH" />
  <button id="allow" disabled>Allow Lemon</button>
  <div class="status" id="status" role="status" aria-live="polite"></div>
  <div class="who">127.0.0.1:${String(port)} &middot; this page only talks to the companion on this computer</div>
</main>
<script>
  const input = document.getElementById('code');
  const button = document.getElementById('allow');
  const status = document.getElementById('status');
  const format = (value) => {
    const compact = value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
    return compact.length > 4 ? compact.slice(0, 4) + '-' + compact.slice(4) : compact;
  };
  const fromHash = location.hash.replace('#', '');
  if (fromHash) input.value = format(fromHash);
  const update = () => { button.disabled = input.value.replace(/[^A-Z0-9]/g, '').length !== 8; };
  input.addEventListener('input', () => { input.value = format(input.value); update(); });
  update();
  location.hash = '';
  button.addEventListener('click', async () => {
    button.disabled = true;
    status.className = 'status';
    status.textContent = 'Pairing…';
    try {
      const response = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: input.value, allow: true }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'pairing failed');
      status.className = 'status ok';
      status.textContent = 'Paired. Lemon can use this Studio now; you can close this tab.';
    } catch (error) {
      status.className = 'status bad';
      status.textContent = error.message;
      button.disabled = false;
    }
  });
</script>
</body>
</html>`;
}
