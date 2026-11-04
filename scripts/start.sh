#!/bin/sh
# Démarrage en production : applique les migrations en attente AVANT d'accepter du trafic.
# `set -e` : si une migration échoue, le script s'arrête et le service ne démarre pas (l'erreur est dans les journaux).
set -e

echo "Application des migrations Prisma…"
npx prisma migrate deploy

echo "Démarrage de l'API…"
exec node dist/server.js
