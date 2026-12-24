#!/usr/bin/env bash
# Upgrade the standard standalone Connect installation. No Compose or proxy changes.
set -euo pipefail
umask 077
app=music-island-connect
repo=ghcr.io/luviel19/music-island-connect
tag=${1:-latest}
[[ $tag == latest || $tag =~ ^[0-9a-f]{40}$ ]] || { echo 'Укажи SHA коммита или latest.' >&2; exit 2; }
image=$repo:$tag
health=http://127.0.0.1:8787/healthz
for cmd in docker curl mktemp flock; do command -v "$cmd" >/dev/null; done
exec 9>"$HOME/.music-island-connect.lock"
flock -n 9 || { echo 'Обновление уже выполняется.' >&2; exit 1; }
id=$(docker inspect -f '{{.Id}}' "$app")
inspect() { docker inspect -f "$1" "$id"; }
check() { [[ $1 == "$2" ]] || { echo "Другая конфигурация ($3). Обновление остановлено до изменений." >&2; exit 1; }; }
check "$(inspect '{{.State.Running}}')" true 'контейнер остановлен'
check "$(inspect '{{with .Config.Labels}}{{with index . "com.docker.compose.project"}}{{.}}{{end}}{{end}}')" '' 'Compose'
check "$(inspect '{{.Config.Image}}' | cut -d: -f1)" "$repo" 'образ'
check "$(inspect '{{range .Mounts}}{{.Name}}:{{.Destination}}:{{.RW}}{{end}}')" music-island-data:/data:true 'том'
check "$(docker port "$id")" '8787/tcp -> 127.0.0.1:8787' 'порт'
case "$(inspect '{{.HostConfig.NetworkMode}}')" in bridge|default) ;; *) echo 'Проверь сеть Docker.' >&2; exit 1;; esac
check "$(docker exec "$id" printenv DB_FILE)" /data/connect.sqlite 'путь к базе'
proxy=$(docker exec "$id" sh -c 'echo "${TRUST_PROXY:-0}"')
[[ $proxy == 0 || $proxy == 1 ]] || exit 1
restart=$(inspect '{{.HostConfig.RestartPolicy.Name}}')
case "$restart" in no|always|unless-stopped) ;; *) echo 'Проверь политику перезапуска.' >&2; exit 1;; esac

docker pull "$image"
digest=$(docker image inspect -f '{{.Id}}' "$image")
docker run --rm "$digest" node -e "if(require('./server/listening').capacity !== 12) process.exit(1)"
check_health() {
  local data
  data=$(curl --noproxy '*' -fs --max-time 3 "$health") || return 1
  [[ $data == *'"ok":true'* && $data == *'"roomLimit":12'* ]] || return 1
  echo "$data"
}
if [[ $(inspect '{{.Image}}') == "$digest" ]] && check_health; then
  echo 'Эта версия уже запущена.'
  exit 0
fi
backup=$(mktemp -d "$HOME/music-island-backup.XXXXXX")
old="$app-old-$(date +%s)"
new=$(docker create --name "$app-next-$$" --restart unless-stopped \
  -p 127.0.0.1:8787:8787 -v music-island-data:/data -e TRUST_PROXY="$proxy" "$image")
rollback() {
  trap - EXIT INT TERM
  echo 'Обновление прервано. Возвращаю прежний контейнер.' >&2
  docker rm -f "$new" >/dev/null || return 1
  if [[ $(inspect '{{.Name}}') != "/$app" ]]; then docker rename "$id" "$app"; fi
  docker update --restart="$restart" "$id" >/dev/null
  docker start "$id" >/dev/null
}
trap rollback EXIT
trap 'exit 1' INT TERM
[[ $(docker inspect -f '{{.Image}}' "$new") == "$digest" ]]
docker stop "$id" >/dev/null
docker cp "$id:/data/." "$backup/"
test -s "$backup/connect.sqlite"
echo "Резервная копия в $backup"
docker update --restart=no "$id" >/dev/null
docker rename "$id" "$old"
docker rename "$new" "$app"
docker start "$new" >/dev/null
for ((i=0;i<30;i++)); do
  sleep 1
  if check_health; then
    trap - EXIT INT TERM
    echo "Connect обновлён. Прежний контейнер остановлен и сохранён как $old."
    exit 0
  fi
done
echo 'Сервер не подтвердил готовность комнат.' >&2
exit 1
