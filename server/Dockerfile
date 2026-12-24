FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production LISTEN=0.0.0.0 PORT=8787 DB_FILE=/data/connect.sqlite
RUN mkdir -p /data && chown node:node /data
COPY --chown=node:node server/relay.js server/groups.js server/listening.js server/
COPY --chown=node:node desktop/room.js desktop/
COPY --chown=node:node src/connect-protocol.js src/
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:8787/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server/relay.js"]
