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

// Route helpers: handlers are plain async functions over the fake event.
export const defineEventHandler = handler => handler
export const getQuery = event => event?.query || {}
export const readBody = async event => event?.body
export const readRawBody = async event => event?.rawBody
export const getRequestHeader = getHeader
export const readMultipartFormData = async event => event?.multipart || null
