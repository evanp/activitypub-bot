export default class BotFactory {
  #context

  async initialize (context) {
    this.#context = context
  }

  async initializeNetwork () {
    ;
  }

  get _context () {
    return this.#context
  }

  get handlesPublic () {
    return false
  }

  async canCreate (username) {
    return false
  }

  async create (username) {
    const name = this.constructor.name
    throw new Error(`${name} class can't create bot named "${username}"`)
  }

  async onPublic (activity) {
    if (!this.handlesPublic) {
      throw new Error('onPublic() called when handlesPublic is falsy')
    }
  }

  async actorOK (actorId, activity) {
    return false
  }
}
