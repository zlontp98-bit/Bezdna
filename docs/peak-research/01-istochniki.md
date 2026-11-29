# Источники и что из них удалось получить

Статусы: **изучен** (прочитан целиком или всё нужное), **частично** (получена только часть), **недоступен** (не открылся из нашей среды). Дата проверки: 29.11.2026.

## 1. Генерация карт и ландшафт

| Источник | Статус | Что получено |
|---|---|---|
| [Snosz / TerrainCustomiser](https://thunderstore.io/c/peak/p/Snosz/TerrainCustomiser/) | изучен (страница и changelog) | Названия компонентов генератора: `PropGrouper` (момент запуска **Early / Late**), `PropSpawner`, `PropSpawner_Sphere`, `LevelGenStep` с модификаторами, `PSC_SurfaceRestrictions`. Правило: спаунеры, меняющие рельеф, кладут в группу Early, деревья и предметы — в Late. Генерация распараллелена через Unity Job System (0.2.2). Есть сид и запекание лайтмапов. Лицензии и ссылки на исходники нет. Вкладка Analysis пуста (второй заход). |
| [Snosz / TerrainRandomiser](https://thunderstore.io/c/peak/p/Snosz/TerrainRandomiser/) | изучен (страница и changelog) | Сид до 999 999 999. Важные предупреждения автора: рельеф «не был рассчитан на перегенерацию во время игры» (долгая загрузка), рассинхрон у игроков, если состояние генератора случайных чисел (RNG) отличается. Шаг «occupation» для лайтмапа ускорен с 2,92 до 0,82 с. Лицензии и исходников нет. |
| [ThomasAusHH / PeakWorkshop](https://github.com/ThomasAusHH/PeakWorkshop) | изучен | В репозитории только описание, медиа и CHANGELOG, **кода нет**, лицензии нет. Полезное из CHANGELOG: «стены, стены тоннелей и навесы можно лезть; плоские потолки — нельзя, как в игре»; «спаунеры предметов следующих этапов заполняются, только когда этап начинается, как в игре»; редактор проверяет, есть ли путь от старта до цели; «rock masses» перестраиваются по сетке (тонкие стенки тоньше ячейки открываются). |
| [peakmap.top](https://peakmap.top/) | частично | Китайская галерея пользовательских карт. В статическом HTML данных нет. |
| [peak.modding-community.com](https://peak.modding-community.com/) | частично | Только главная страница вики моддеров со ссылками. Технического содержания нет. |
| [PEAKModding / PEAKLib](https://github.com/PEAKModding/PEAKLib) | изучен (клон, 281 коммит, MIT) | Библиотека для модов: UI, предметы, конфиги, бандлы. К генерации мира не относится. Подтверждает имена игровых классов (`Character`, `Item`, `PauseMenuControlsPage`). |
| [qWojtpl / PeakMap](https://github.com/qWojtpl/PeakMap) | изучен (клон, 120 коммитов, **лицензии нет**) | BepInEx-плагин, который сам снимает карту каждого сегмента. Из кода видно: `Singleton<MapHandler>.Instance.segments[i]` — `MapSegment` с полями `biome`, `segmentParent`, `segmentCampfire`, `wallNext`, `wallPrevious`. Внутри сегментов есть `EnablingSubstep`. Иерархия Mesa: `Desert_Segment / Platteau / Rocks / Timple / Enterences`. В `WebApp/data` лежат **320 рендеров 8K** (40 островов, Level_81…120, вид сверху и сбоку по сегментам) — главный визуальный материал этого исследования. |
| [zengm32343 / peak-map-tools](https://github.com/zengm32343/peak-map-tools) | изучен (MIT) | Самый ценный технический источник. Сцены лежат в `Assets/8_SCENES/Generated/Level_N`. Ассет `MapBaker` хранит `ScenePaths` и `BiomeIDs`. Смена дня: `NextLevelService`, эпоха 14.06.2025 17:00 UTC, `index = floor(часы/24)`, уровень = `ScenePaths[index % N]`. Карта: `Map/Biome_N`, служебный `Map/VOID`. `StatueSpawnRandomizationStep` — шаг случайного выбора во время игры. `LODGroup` и `*_AutoLOD`. Текстуры скал — серый шум, цвет задаётся параметрами материала (base/top). |
| [thunderstore.io/c/peak](https://thunderstore.io/c/peak/) | частично | Прочитана 1 страница из 75; поиск и API закрыты для роботов, нужные моды найдены через поисковик (`12-vtoroy-zahod.md`). Полезное: TrueFinalAscent (все биомы в одном подъёме), BetterRopePlacement (якоря верёвки 2,2–4 м). |
| [github.com/topics/peak-game](https://github.com/topics/peak-game) | изучен | 14 репозиториев. Тематические (PeakPeek, Peak-Hiking-GPS, unity-peak-project-patcher, peak-summit-hub) и peak-a-map разобраны во втором заходе, см. `12-vtoroy-zahod.md`. Исходников генератора среди них нет. |
| [peakmap.today/schedule](https://www.peakmap.today/schedule) | изучен | Пул **208 карт**, смена в 17:00 UTC. Варианты биомов: Shore (Red Beach, Blue Beach, Snake Beach, Black Sand, Jelly Hell), Roots (Deep Woods, Clearcut), Tropics (Ivy, Bombs, Thorny, Pillars), Alpine (Lava, Geyser Hell), Mesa (Dynamite Hell, Cactus Forest, Cactus Hell, Tumbler Hell), Caldera + The Kiln, Gloom + The Citadel. |
| [peakmap.org](https://peakmap.org/) | частично | Снимок данных от 09.09.2026, «ротация не подтверждена». Слои: багаж, колокольни, животные, амулеты, гробница. |
| [peakmapnow.com/map/captures](https://peakmapnow.com/map/captures/) | изучен | Подтверждает пул из 208 карт и сброс в 17:00 UTC. Ссылается на таблицу ротации snowy-bunny/peak-a-map (MIT) и снимки qWojtpl. По вики: 4 костра (в конце каждого сегмента) и 4 статуи. |

**Расхождение.** peak-map-tools (версия игры 2.6.b) пишет про 21 остров `Level_0…20`, сайты (патч 3.0.0) — про 208. Наша выборка (Level_81…120) и уровни в журнале `Bezdna_PEAK_terrain_study.md` (Level_100…120) совпадают с пулом из 208. Вывод: с патчем 3.0.0 пул вырос. Это **предположение**, основанное на номерах.

## 2. Скриншоты и визуальные материалы

| Источник | Статус | Что получено |
|---|---|---|
| [Steam: скриншоты сообщества](https://steamcommunity.com/app/3527290/screenshots/) | частично | Страница открылась (2 страницы, 20 ссылок на снимки), но **сами картинки скачать не удалось**: хост `images.steamusercontent.com` закрыт для нашей среды, а повторная попытка через загрузчик страниц упёрлась в ограничение частоты. Снимки игроков в анализ **не вошли**. |
| [peakmapnow.com/map/captures](https://peakmapnow.com/map/captures/) | частично | Таблица и описание есть. Картинки этих снимков — те же рендеры qWojtpl, которые мы изучили напрямую из репозитория. |
| [MobyGames promo](https://www.mobygames.com/game/243696/peak/promo/) | недоступен | Ошибка клиента 4xx. |
| [peak.wiki.gg](https://peak.wiki.gg/) | изучен (главная, Locations/Biomes, Stamina bar; во втором заходе ещё 8 страниц) | Пары биомов, история патчей, числа выносливости и урона от падения. |
| [SteamDB screenshots](https://steamdb.info/app/3527290/screenshots/) | частично | Вместо скриншотов пустые заглушки; есть только превью трейлеров. |
| [reddit.com/r/PeakGame](https://www.reddit.com/r/PeakGame/) | недоступен | Сайт блокирует автоматическое чтение. |
| [medal.tv/games/peak](https://medal.tv/games/peak) | частично | Список клипов есть, ссылок на снимки в тексте страницы нет. |

**Сколько изображений проанализировано на самом деле.** 320 рендеров qWojtpl (40 островов × 8 видов) — все прошли автоматические измерения (доля открытого пространства, совпадение силуэтов). Из них около 100 просмотрены глазами в виде сводных листов, 4 — крупными фрагментами в полном разрешении. Плюс 2 снимка из архива проекта (`cave-kit/`). Это **не** 200 разных игровых скриншотов: это обзорные рендеры сверху и сбоку, без героя в кадре. Снимков игроков «изнутри» (узкие проходы глазами персонажа) получить не удалось. Этот пробел закрывают только данные геометрии (раздел 3).

## 3. Трёхмерная геометрия (материалы проекта)

| Файл | Статус | Что сделано |
|---|---|---|
| `PEAK_20_GLB.zip` | **не найден** в проекте | — |
| `Bezdna_PEAK_terrain_study.md` | изучен | Лежит внутри `Bezdna_Cave_Generation_Kit.zip`. Таблица 20 уровней, 96 пар пересечений, стартовые размеры в H. Используется как опора, заново не повторялся. |
| `Bezdna_gameplay_research.md` | **не найден** | — |
| `Bezdna_PEAK_lab.zip` | **не найден** | — |
| `Bezdna_Cave_Generation_Kit.zip` | изучен | Кроме study: `Caldera-Bezdna.md`, `Bezdna-Rift.glb/.html`, `Bezdna_Mesa_116.html` (внутри — геометрия Mesa 116: 65 сеток и 4253 экземпляра), `PEAK-Alpine-114.glb` (4360 экземпляров, 39 материалов, сжатие meshopt, GPU-инстансинг). Мы **заново измерили** обе геометрии своими скриптами (см. `03-izmereniya.md`). |

Геометрия 20 карт целиком в этот раз недоступна: есть только Mesa 116 и Alpine 114. Остальные 18 описаны в study по прошлым измерениям.

## 4. Физика и механики персонажа

| Источник | Статус | Что получено |
|---|---|---|
| [llleixx / BetterRagdollEnhanced](https://github.com/llleixx/BetterRagdollEnhanced) | изучен (**лицензии нет**) | Падение в рэгдолл длится 0,5 с, толчок 322 по средней скорости. Используются `Character.Fall(...)` (RPC), `character.data.fallSeconds`, `currentRagdollControll`, `refs.ragdoll.partList`. Вывод автора: устойчивое физическое управление в рэгдолле «сложнее, чем ожидалось». |
| [LamiiaSuu / Rope-Swing-Mod](https://github.com/LamiiaSuu/Rope-Swing-Mod) | изучен (**лицензии нет**) | Верёвка — цепочка сегментов с `Rigidbody`. `CharacterRopeHandling.maxRopeAngle` (мод ставит 150°), `climbingAPI.GetSegmentFromPercent`. Раскачка через силы на сегменты. |
| [EvaisaDev / peak-thirdperson](https://github.com/EvaisaDev/peak-thirdperson) | изучен (**лицензии нет**) | Камера от третьего лица: `SphereCast` от торса назад, при попадании камера ставится в точку попадания минус отступ. Тот же приём уже есть в Bezdna (PR #8, #26). |
| [ThomasAusHH / FollowMe-Peak](https://github.com/ThomasAusHH/FollowMe-Peak) | изучен (GPL-3.0) | Запись и показ маршрутов игроков по биомам. Полезная идея для нас: записывать пути ботов и показывать их линиями, чтобы видеть реальные маршруты. Код GPL не копировать. |
| PEAKLib | изучен | См. выше. Механик лазания в нём нет. |

~~Исходного кода механики лазания PEAK ни в одном источнике нет.~~ Найден в третьем заходе: декомпилированный код игры в TropicalFrog3/Peak-Extension-Plus. Углы и выносливость оттуда в `13-tretiy-zahod.md`, раздел 3.

## 5. Доклады и разборы

| Источник | Статус | Что получено |
|---|---|---|
| [YouTube iqrHchFF56M](https://www.youtube.com/watch?v=iqrHchFF56M) | недоступен | Пришла только оболочка страницы, без названия и субтитров. |
| [GDC Vault: Putting the Friends in Friendslop](https://www.gdcvault.com/play/1035941/Putting-the-Friends-in-Friendslop) | частично | Доступна только аннотация (Nick Kaman, Aggro Crab, GDC 2026). Игра выросла из «месячного гейм-джема в Корее». Запись только для подписчиков. |
| [Game Developer: lessons in friendslop](https://www.gamedeveloper.com/business/peak-co-developer-aggro-crab-shares-lessons-in-friendslop) | изучен | Ключевые факты о генерации (см. `02-kak-ustroen-peak.md`). |

## Третий заход

Новые источники (декомпилированный код игры, PLL_Library, TerrainCustomiserCN, Foothold и другие) со статусом и лицензиями перечислены в `13-tretiy-zahod.md`, раздел 1.

## Лицензии и что из этого следует

- **MIT** (PEAKLib, peak-map-tools): можно было бы использовать код с указанием авторства. Мы его не копировали: он для Unity и C#/Python, Bezdna на JS.
- **GPL-3.0** (FollowMe-Peak): код в Bezdna не переносить, иначе вся игра должна стать GPL.
- **Без лицензии** (PeakMap, PeakWorkshop, BetterRagdollEnhanced, Rope-Swing-Mod, peak-thirdperson): по умолчанию все права у авторов. Только читать и брать идеи.
- **Декомпилированный код PEAK** (Peak-Extension-Plus): права у Landfall / Aggro Crab. Только прочитан, описан своими словами. В Bezdna ничего не переносится.
- **AFRL** (PLL_Library): только просмотр, без копирования и производных.
- **Ассеты PEAK** (геометрия Mesa 116, Alpine 114, рендеры qWojtpl): принадлежат Aggro Crab / Landfall. Только измерения и принципы. В игру и в репозиторий не кладём.
