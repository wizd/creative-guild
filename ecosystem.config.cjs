// One process on purpose: SQLite has a single writer and the fork limiter lives in memory.
module.exports = {
  apps: [
    {
      name: 'creative-guild',
      cwd: __dirname,
      script: 'node_modules/next/dist/bin/next',
      args: `start -p ${process.env.PORT || 3000}`,
      exec_mode: 'fork',
      instances: 1,
      max_memory_restart: '700M',
      exp_backoff_restart_delay: 200,
      env: { NODE_ENV: 'production' },
    },
  ],
};
