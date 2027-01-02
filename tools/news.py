#!/usr/bin/env python3
"""Список «Что нового» для окна после обновления (game/src/updated.js). Запускает android/build.sh.

  python3 tools/news.py > news.json

Берётся сам из истории: каждый влитый PR, который менял game/, даёт одну строку — свой заголовок.
Поэтому заголовок PR пишем для игрока: что появилось в игре. Чтобы сказать подробнее, в сообщение
любого коммита этого PR добавляем строки «Новое: …» (одна строка — один пункт), они заменят заголовок.
«Новое: нет» убирает изменение из списка.
"""
import json
import re
import subprocess

LIMIT = 40
OTHERS = r'(?:Rust|PEAK|Minecraft)'


def own(text):
    """Чужие игры игроку не называем: «, как в Rust» убираем, а что так не исправить, пропускаем."""
    text = re.sub(rf',?\s*как в {OTHERS}\b', '', text, flags=re.I)
    return '' if re.search(rf'\b{OTHERS}\b', text, re.I) else text


def git(*args):
    return subprocess.run(['git', *args], check=True, capture_output=True, text=True).stdout


def lines(title, messages):
    """Пункты одного изменения: строки «Новое: …» или, если их нет, заголовок."""
    notes = [n.strip() for n in re.findall(r'^Новое:[ \t]*(\S.*)$', messages, re.M)]
    if notes:
        return [n for n in dict.fromkeys(notes) if n.lower().rstrip('.') != 'нет']
    return [title] if title else []


def news(limit=LIMIT):
    out = []
    # запас втрое: в истории через один идут коммиты «Сборка APK»
    log = git('log', '--first-parent', f'-{limit * 3}', '--format=%H%x1f%P%x1f%s%x1f%b%x1e')
    for rec in filter(None, (r.strip('\n') for r in log.split('\x1e'))):
        sha, parents, subject, body = rec.split('\x1f')
        parents = parents.split()
        if not parents or not git('diff', '--name-only', parents[0], sha, '--', 'game').strip():
            continue
        if len(parents) > 1:
            title = next((s.strip() for s in body.splitlines() if s.strip()), '')
            messages = git('log', '--no-merges', '--format=%B', f'{parents[0]}..{sha}') + body
        else:
            title, messages = subject, body
        # та же версия, что кладёт в игру build.sh: по ней окно находит, что игрок уже видел
        version = git('log', '-1', '--format=%H', sha, '--', 'game').strip()
        out.append({'v': version, 'text': [t for t in map(own, lines(title, messages)) if t]})
        if len(out) == limit:
            break
    return out


if __name__ == '__main__':
    print(json.dumps(news(), ensure_ascii=False, separators=(',', ':')))
