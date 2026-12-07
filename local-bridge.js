(() => {
  const call = method => async (...args) => {
    const response = await fetch('/api', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ method, args })
    });
    if (!response.ok) throw new Error('Local editor request failed');
    return response.json();
  };
  const status = call('status');
  window.luxe = {
    presence: {
      start: call('start'), update: call('update'), stop: call('stop'), status,
      onStatus(listener) {
        let active = true;
        const timer = setInterval(async () => {
          try {
            const current = await status();
            if (active) listener(current);
          } catch {
            if (active) listener({ phase: 'error', detail: 'Local service disconnected.', recovery: 'Restart the local editor.' });
          }
        }, 1500);
        return () => { active = false; clearInterval(timer); };
      }
    },
    presets: { list: call('list'), save: call('save'), rename: call('rename'), remove: call('remove') }
  };
})();
