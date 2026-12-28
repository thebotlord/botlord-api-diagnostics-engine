const { createServer } = require('./src/http');

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  createServer().listen(port, '127.0.0.1', () => {
    console.log(`Botlord · synthetic local workspace: http://127.0.0.1:${port}`);
  });
}
