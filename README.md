# Тайный Музыкант 🎄🎵

Telegram-бот и **Telegram Mini App** для рождественской игры «Тайный Музыкант» (формат «Тайный Санта» для музыкального чата).

## Возможности

- **Приветственный экран и 3-шаговая анкета** — имя, телефон, инструмент/роль в чате, размер одежды, адрес проживания, удобные ПВЗ, пожелания и список «чего не дарить».
- **Ожидание жеребьёвки** — живой таймер до жеребьёвки, таймлайн сезона, вишлист со ссылками на товары (WB, Ozon, Яндекс Маркет и др.), список участников.
- **Жеребьёвка** — случайное распределение с взаимными семейными исключениями. При сложных ограничениях алгоритм ищет полное паросочетание. Запуск вручную или по расписанию (`auto_draw`).
- **Двухэтапная отправка подарка** — сначала можно отметить «Подарок в пути» (указав только службу доставки), а код получения и скриншот штрихкода ПВЗ добавить позже, когда посылка приедет; получатель сразу получает пуш в Telegram.
- **Сжатие фото в AVIF + Selectel S3** — загруженные скриншоты штрихкодов и фото в чате автоматически конвертируются сервером в AVIF (`libvips`) и загружаются в Selectel S3 (либо на локальный диск, если S3 не настроен), раздаются только участникам пары и админу.
- **Два раздельных анонимных чата в реальном времени** — «Кому дарю» и «Мой Тайный Музыкант» через WebSocket (`/ws`) с дублированием уведомлений в Telegram и вложением фото.
- **Раскрытие имён** — конверт с именем дарителя и его рождественским поздравлением (`reveal_message`), режимы раскрытия настраиваются админом.
- **Встроенная админка** — переключатель `Игра / Админ` в шапке Mini App, тумблер **«Анти-спойлер»** (скрывает дарителя самого админа), кольца прогресса, карточки участников, управление парами и исключениями, настройки и рассылки в Telegram.
- **Темы Telegram** — светлая и тёмная темы автоматически синхронизируются с клиентом Telegram.

## Структура репозитория

```text
.
├── backend/              # Go 1.26+ API, WebSocket, Telegram Bot (Long Polling), планировщик, AVIF/S3
│   ├── cmd/server/       # Точка входа
│   ├── internal/
│   │   ├── api/          # REST API, auth middleware, /ws, /api/media
│   │   ├── auth/         # Проверка подписи Telegram WebApp initData (HMAC-SHA256)
│   │   ├── bot/          # Telegram Bot API (Long Polling + пуш-уведомления)
│   │   ├── config/       # Загрузка .env / переменных окружения
│   │   ├── db/           # pgx/v5 репозиторий и встроенные SQL-миграции
│   │   ├── draw/         # Алгоритм жеребьёвки с исключениями
│   │   ├── media/        # Конвертация в AVIF (vipsthumbnail) + Selectel S3 / local fallback
│   │   ├── scheduler/    # Авто-жеребьёвка и авто-раскрытие по таймеру
│   │   └── ws/           # WebSocket-хаб для мгновенных чатов и обновлений
│   └── Dockerfile
├── frontend/             # React 19 + TypeScript + Vite 6 + Tailwind CSS v4 (Telegram Mini App)
│   ├── public/assets/    # Иллюстрации (WebP)
│   └── src/
│       ├── api/          # Типизированный REST + WebSocket клиент
│       ├── components/   # Общие UI-компоненты (BottomDock, ModalSheet, BarcodeViewerModal и др.)
│       ├── screens/      # Все экраны пользователя + screens/admin/AdminView.tsx
│       └── telegram/     # Интеграция с Telegram WebApp SDK
├── deploy/               # Caddyfile + мультистейдж Dockerfile (сборка frontend + Caddy Auto-HTTPS)
├── docker-compose.yml    # Продакшн-стек: PostgreSQL 16 + Go Backend + Caddy (HTTPS)
├── docker-compose.dev.yml# Локальный PostgreSQL 16 для разработки
└── .env.example          # Шаблон переменных окружения
```

## Локальная разработка

### Требования
- Go 1.26+
- Node.js 22+
- Docker (для PostgreSQL)
- Для конвертации фото в AVIF локально на Linux/Ubuntu:
  ```bash
  sudo apt-get install -y libvips-tools libheif-plugin-aomenc libheif-plugin-libde265
  ```
  (на macOS: `brew install vips`).

### 1. Поднять базу данных
```bash
docker compose -f docker-compose.dev.yml up -d
```

### 2. Запустить Go-бэкенд
Скопируйте `.env.example` в `.env` (или передайте переменные напрямую). Для тестирования в обычном браузере без Telegram включите `DEV_AUTH_BYPASS=true`:

```bash
cd backend
DATABASE_URL="postgres://secret_musician:secret_musician@localhost:5432/secret_musician?sslmode=disable" \
ADMIN_TELEGRAM_IDS="100001" \
DEV_AUTH_BYPASS=true \
LOCAL_MEDIA_DIR=./data/media \
go run ./cmd/server
```

Миграции БД из `backend/internal/db/migrations` применяются автоматически при старте сервера.

### 3. Запустить фронтенд (Vite Dev Server)
```bash
cd frontend
npm install
npm run dev
```

Откройте `http://localhost:5173`. Вне Telegram сверху появится компактная DEV-панель для переключения между ролями (`Админ`, `Игрок 2`, `Игрок 3`, `Игрок 4`) и светлой/тёмной темой. Vite автоматически проксирует `/api` и `/ws` на `http://localhost:8080`.

## Настройка Telegram-бота (BotFather)

1. Создайте бота через `@BotFather` и получите `BOT_TOKEN`.
2. Узнайте свой Telegram ID (например, через `@userinfobot`) и укажите его в `ADMIN_TELEGRAM_IDS`.
3. Бот работает через **Long Polling** — публичный webhook не требуется, но для самого Mini App нужен HTTPS-домен (`WEBAPP_URL=https://your-domain.com`).
4. При старте бэкенд автоматически вызывает `setChatMenuButton` и привязывает кнопку меню к `WEBAPP_URL`.

## Настройка Selectel S3 (опционально)

Все фото (штрихкоды ПВЗ, вложения в чате) конвертируются на сервере в AVIF.
Если `S3_ENDPOINT` пуст — файлы сохраняются в Docker-том `media_data` (`/app/data/media`).
Чтобы хранить медиа в **Selectel Object Storage**, заполните в `.env`:

```env
S3_ENDPOINT=https://s3.ru-1.storage.selcloud.ru
S3_REGION=ru-1
S3_BUCKET=your-private-bucket
S3_ACCESS_KEY=your-access-key
S3_SECRET_KEY=your-secret-key
S3_FORCE_PATH_STYLE=true
```

Бакет рекомендуется держать **приватным** — бэкенд проверяет права доступа (ACL) и проксирует изображения по `/api/media/{key}` только участникам соответствующей пары и администратору.

## Деплой на VPS (Docker Compose + Caddy)

1. Направьте A-запись вашего домена (например, `musician.example.com`) на IP сервера.
2. Склонируйте репозиторий на VPS, создайте `.env` из `.env.example` и заполните:
   - `BOT_TOKEN`
   - `WEBAPP_URL=https://musician.example.com`
   - `DOMAIN=musician.example.com`
   - `ADMIN_TELEGRAM_IDS=...`
   - `POSTGRES_PASSWORD=...`
   - `DEV_AUTH_BYPASS=false`
   - (по желанию) параметры `S3_*` для Selectel.
3. Запустите стек:
   ```bash
   docker compose up -d --build
   ```

Caddy автоматически получит и обновит Let's Encrypt TLS-сертификат, будет раздавать собранный React-фронтенд и проксировать `/api/*` и `/ws` на Go-бэкенд.

## Проведение игры

До жеребьёвки организатор задаёт расписание и исключения. Планировщик проверяет время каждые 30 секунд. Регистрация закрывается при успешном распределении. Если пар нет из-за ограничений, можно изменить исключения до следующей попытки. При выходе участника его исключения скрываются и действуют снова после возвращения.

Пары, переход в игру и задания на рассылку результатов сохраняются одной транзакцией. Повторный запуск отклоняется. После розыгрыша следить за очередью и ошибками отправки можно на экране «Обзор». Доставка в Telegram может повториться при сбое между отправкой и записью подтверждения. Повторное уведомление содержит того же получателя.

Этапы меняются автоматически. В режиме «Вручную админом» после жеребьёвки на экране «Обзор» появляется действие «Открыть конверты всем» с подтверждением.

## Тестирование

Для интеграционных тестов задайте `TEST_DATABASE_URL` с адресом отдельной тестовой PostgreSQL и правом создавать схемы. Каждый тест создаёт и удаляет собственную схему.

```bash
# Backend unit tests (Telegram HMAC auth, derangement draw solver, libvips AVIF converter)
cd backend && go test -v ./...

# Frontend TypeScript check + production bundle
cd frontend && npm run build
```
