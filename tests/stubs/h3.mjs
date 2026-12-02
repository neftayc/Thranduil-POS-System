// Minimal stand-in for h3 so server modules can be loaded outside Nuxt in tests.
export const createError = input => Object.assign(new Error(input?.statusMessage || 'error'), input)

// Cookie helpers over a fake event: { cookies: {name: value}, headers: {}, setCookies: [], context: {} }.
export const getCookie = (event, name) => event?.cookies?.[name]
export const setCookie = (event, name, value, options) => {
  event.cookies = { ...(event.cookies || {}), [name]: value }
  ;(event.setCookies ||= []).push({ name, value, options })
}
export const deleteCookie = (event, name, options) => {
  if (event.cookies) delete event.cookies[name]
  ;(event.setCookies ||= []).push({ name, value: '', options, deleted: true })
}
export const getHeader = (event, name) => event?.headers?.[String(name).toLowerCase()]
