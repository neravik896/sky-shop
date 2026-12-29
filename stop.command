#!/bin/zsh
set -eu
cd "${0:A:h}"
if [[ ! -f data/shop.sqlite ]]; then
  echo 'Локальная база ещё не создана.'
  exit 0
fi
# Only stop a local Node process in this folder with this exact shop database open.
found=0
for shop_pid in $(/usr/sbin/lsof -t "$PWD/data/shop.sqlite" 2>/dev/null || true); do
  executable="$(/bin/ps -p "$shop_pid" -o comm= 2>/dev/null || true)"
  cwd_path="$(/usr/sbin/lsof -a -p "$shop_pid" -d cwd -Fn 2>/dev/null | /usr/bin/sed -n 's/^n//p')"
  if [[ "${executable:t}" == node && "$cwd_path" == "$PWD" ]] && /usr/sbin/lsof -a -p "$shop_pid" -iTCP -sTCP:LISTEN -t >/dev/null 2>&1; then
    kill -TERM "$shop_pid"
    found=1
    echo 'Сервер и бот SKY SHOP завершают работу.'
  fi
done
if [[ $found == 0 ]]; then echo 'Запущенный локальный сервер SKY SHOP не найден.'; fi
