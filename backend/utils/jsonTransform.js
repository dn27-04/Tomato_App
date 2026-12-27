/** Shared JSON transform: exposes `id`, hides Mongo internals and secrets. */
export function cleanJsonTransform(_doc, ret) {
  ret.id = String(ret._id)
  delete ret._id
  delete ret.__v
  delete ret.password
  return ret
}

export function cleanSubdocumentTransform(_doc, ret) {
  if (ret._id) {
    ret.id = String(ret._id)
    delete ret._id
  }
  return ret
}

export function paginationFromQuery(query, defaults = { page: 1, limit: 20, maxLimit: 100 }) {
  const page = Math.max(1, parseInt(query.page, 10) || defaults.page)
  const limit = Math.min(defaults.maxLimit, Math.max(1, parseInt(query.limit, 10) || defaults.limit))
  return { page, limit, skip: (page - 1) * limit }
}

export function paginated(items, total, page, limit) {
  return {
    items,
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
      hasNext: page * limit < total,
      hasPrev: page > 1,
    },
  }
}

export function escapeRegex(value = '') {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
