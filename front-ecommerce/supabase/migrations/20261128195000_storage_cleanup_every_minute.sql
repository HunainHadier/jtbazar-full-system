select cron.alter_job(
  (select jobid from cron.job where jobname='jtbazar-storage-cleanup-every-5-minutes'),
  schedule := '* * * * *'
);