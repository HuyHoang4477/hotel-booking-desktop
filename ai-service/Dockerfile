FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production AI_HOST=0.0.0.0 AI_PORT=8091
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
USER node
EXPOSE 8091
CMD ["node", "src/index.js"]
