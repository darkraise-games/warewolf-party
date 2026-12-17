FROM node:22-bookworm-slim
WORKDIR /game
RUN mkdir /community && chown node:node /community
COPY host.cjs ./
COPY web/ ./web/
USER node
ENV VILLAGE_STATE=/community/village.json VILLAGE_MATCHMAKING=1 VILLAGE_MANAGEMENT=1
CMD ["sh", "-ec", "VILLAGE_RANK_KEY=$(cat /keys/game/rank); export VILLAGE_RANK_KEY; exec node host.cjs 17971 web"]
