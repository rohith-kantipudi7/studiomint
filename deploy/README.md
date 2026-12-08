# Independent public and team services

The public image serves only `dist`. The team image serves `dist-workspace` through the authenticated Node service, with shared projects and accounts on a separate persistent volume. Neither service needs the other's process to run.

Build with the real public/team origins:

```sh
docker build -f deploy/Dockerfile.public --build-arg VITE_WORKSPACE_URL=https://team.your-studio-domain.com -t studio-mint-public .
docker build -f deploy/Dockerfile.workspace --build-arg VITE_PUBLIC_SITE_URL=https://your-studio-domain.com -t studio-mint-team .
```

Run the public image behind the public host. Run the team image behind a separate internal HTTPS host, optionally restricted by the studio's network/VPN or identity gateway. Pass `STUDIO_WORKSPACE_URL=https://team.your-studio-domain.com` and an administrator-generated `STUDIO_SETUP_TOKEN` through environment/secret injection, and mount a persistent volume at `/data`. Publish the team container's port only to the reverse proxy. Production cookies require HTTPS.

Create the first administrator through the team host using the setup token, remove that bootstrap token after setup, then invite designers from **Team & access**. There is no bundled user/password. This implementation runs one writer process per data volume; use a transactional database/object store before horizontally scaling writers.

See [the service guide](../services/workspace/README.md) for API contracts, backups, member/session controls and environment settings. These images/configurations are prepared deployment artifacts; no remote service has been deployed by this change.
