export function connectionError(error: unknown): string {
  const failure = error as { name?: string; cause?: { code?: string } }
  const code = failure?.cause?.code || failure?.name || 'UNKNOWN'
  if (['SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'].includes(code)) {
    return `Node.js не доверяет сертификату сервиса (${code}). Нужен корпоративный корневой сертификат в настройках Node.js.`
  }
  if (['TimeoutError', 'AbortError', 'UND_ERR_CONNECT_TIMEOUT', 'ETIMEDOUT'].includes(code)) {
    return `Истекло время подключения (${code}). Запустите RPM из своего PowerShell при подключённом VPN.`
  }
  if (['ENOTFOUND', 'EAI_AGAIN'].includes(code)) return `Имя сервера не найдено (${code}). Проверьте корпоративный DNS и VPN.`
  if (code === 'ECONNRESET') return 'Соединение сброшено (ECONNRESET). Проверьте VPN, прокси и запуск приложения из своего PowerShell.'
  if (code === 'ECONNREFUSED') return 'Сервис отклонил соединение (ECONNREFUSED). Проверьте адрес и порт.'
  return `Не удалось выполнить запрос (${code}). Проверьте URL и доступность сервиса из Node.js.`
}
