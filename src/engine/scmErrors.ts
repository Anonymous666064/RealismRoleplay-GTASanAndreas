export class UnsupportedScmCommand extends Error {
  constructor(readonly offset: number, readonly opcode: number, readonly command: string, readonly detail = '') {
    super(`Unsupported SCM command ${command} (0x${opcode.toString(16)}) at ${offset}${detail ? `: ${detail}` : ''}`);
  }
}

/** A decoded command whose handler needs a world adapter the host does not supply. */
export class MissingWorldAdapter extends UnsupportedScmCommand {}

/** The entity will be available later. The thread retries the same command on its next tick. */
export class ScmEntityPending extends UnsupportedScmCommand {
  constructor(what: string) {
    super(-1, 0, 'AN_ENTITY_THE_BROWSER_IS_STILL_BUILDING', what);
  }
}

/** A synchronous streaming command suspends the entire script pass. */
export class ScmScenePending extends ScmEntityPending {
  constructor(what='scene terrain') { super(what); }
}
