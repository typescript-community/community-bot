FROM node:26
WORKDIR /usr/src/app

COPY package-lock.json ./
COPY package.json ./

RUN npm install

COPY . .

RUN npm run build

CMD [ "node", "dist/index.js" ]
