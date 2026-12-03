# Private RPM 2.0 pilot

Use one single-user installation per pilot participant or facilitator. Put the entire app behind private network access or an authenticated reverse proxy. The workspace role switcher uses one shared application identity.

## Verify the sample workflows

1. Set the runtime database URL, the NextAuth URL for the private hostname, and a fresh NextAuth secret.
2. Run `npm ci`, apply migrations with `npx prisma migrate deploy`, and run `npm run db:seed:pilot` against a disposable pilot database. The sample script adds two fictional products using reserved slugs and skips products it has already added.
3. Build with `npm run build` and start with `npm run start`. Confirm that the gateway covers every app route, including the Company view.
4. Ask each participant to turn interview notes into linked evidence, decide what to do with a hypothesis, and check a feature and its planned extension in Sales.
5. Record whether each task was completed, how long it took, incorrect answers, and workarounds. Use fictional interview notes when checking AI.

## Rehearse a v1.0 upgrade

Restore the v1.0 backup to a separate database. Point the app and Prisma at that copy. Check that the copy matches the baseline before registering it, then apply the pilot migration and audit the relationships.

```sh
npx prisma migrate diff --from-url "$DATABASE_URL" --to-schema-datamodel ./v1.0.prisma --exit-code
npx prisma migrate resolve --applied 20260808000000_v1_baseline
npx prisma migrate deploy
npm run db:audit:links
```

Obtain `v1.0.prisma` with `git show v1.0:prisma/schema.prisma > v1.0.prisma`. If the baseline diff is nonempty, inspect it before running either migration command. Confirm that representative products and features survived the upgrade, and rehearse restoring the original backup. For an empty database, run `migrate deploy` directly so both migrations run.

## Optional AI connection

Set `AI_API_URL` to the complete chat completions URL, `AI_MODEL` to the provider's model ID, and `AI_API_TOKEN` to the server-side bearer token. Set `AI_JSON_MODE=true` only if the provider supports JSON object mode. Test the Segments onboarding step with a fictional product description. Confirm that there is no database write until the draft is selected and saved.

Enable `AI_TRANSCRIPTS_ENABLED=true` only for the separate conversation experiment. Use fictional transcripts for the initial check. Compare time to draft a usable insight and note how much editing it needs. Each AI draft shows a verbatim excerpt and can be copied into the existing form for review before saving.

## Импорт вместо демопродукта

Обычный `npm run db:seed` создаёт пользователя для пустого рабочего пространства. Команды `db:seed:clm` и `db:seed:pilot` предназначены для отдельных демобаз.

Если в существующей базе остался исходный демопродукт Рутокен CLM, сделайте резервную копию. В окружении приложения выполните `npm run db:remove:clm-demo` для просмотра целевого продукта и числа зависимых записей. `npm run db:remove:clm-demo -- --apply` удаляет этот продукт и его каскадные связи. Повторный запуск в отсутствие демопродукта завершается без изменений.

В разделе «Продукты → Импортировать продукт» выберите экспорт Confluence в Word (.doc) или HTML. Просмотрите извлечённый текст, затем запустите разбор. Для импорта нужен настроенный AI_API_URL, AI_MODEL и AI_API_TOKEN. Сервис получает текст разделов и таблиц. Иллюстрации и документы по ссылкам не обрабатываются. Результат с цитатами доступен для проверки до сохранения. Повторное сохранение того же файла открывает уже импортированный продукт. Для проверки используйте HTTPS или localhost.

## Подключение ИИ через интерфейс

Откройте «Обзор → Подключение ИИ» или /settings/ai. Введите базовый URL и токен, нажмите «Получить модели», выберите модель и сохраните подключение. Настройки сохраняются на сервере в .rpm-ai.json вне Git и применяются без перезапуска. Если файл настроек отсутствует, используются значения из .env. Токен хранится в серверном файле и не возвращается в браузер; поле позволяет оставить сохранённый токен. Для многопользовательского размещения требуется разграничение доступа к настройкам.

На странице создания продукта есть вход в мастер импорта. После разбора материалов мастер последовательно предлагает согласовать карточку продукта, сегменты и покупателей, задачи клиентов, фичи, обещания, планы, конкурентов и материалы. Кнопка «Назад» сохраняет текущие правки в черновике. Запись в базу выполняется на последнем шаге. Перезагрузка страницы сбрасывает несохранённый черновик.
