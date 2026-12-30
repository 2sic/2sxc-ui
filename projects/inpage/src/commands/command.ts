import { ContextHelpers } from '../context/bundles/ContextHelpers';
import { ButtonDefinition } from '../toolbar/config/button-definition';
import { Debug } from '../constants/debug';
import { attachFloatingNote } from './floating-note';

/**
 * @internal
 */
export const iconPrefix = 'icon-sxc-';
/**
 * @internal
 */
export const tlbI18nPrefix = 'Toolbar.';

const debugFloatingNote = Debug.parts.CommandFloatingNote;

/**
 * @internal
 */
export class CommandDefinition {
  constructor(public name: string) {
  }

  /** the defaults are important for new buttons that just know this command */
  buttonDefaults: Partial<ButtonDefinition>;

  /**
   * @internal
   */
  mergeDefaults(translateKey: string, icon: string, uiOnly: boolean, partOfPage: boolean, more: Partial<ButtonDefinition>): void {
    if (typeof (partOfPage) !== 'boolean')
      throw 'partOfPage in commands not provided, order will be wrong!';

    this.buttonDefaults = {
      icon: () => `${iconPrefix}${icon}`,
      title: () => `${tlbI18nPrefix}${translateKey}`,
      uiActionOnly: () => uiOnly,
      partOfPage: () => partOfPage,
      color: () => undefined,

      /** Initialize a Floating UI note if the button has one. */
      attachNote: (ctx, tag) => {
        const ui = ContextHelpers.getRule(ctx)?.ui;
        let note = ui?.note;

        if (!note && more.notes) {
          const notes = more.notes(ctx);
          if (notes?.length) note = notes[0];
        }

        if (!note?.note) return undefined;

        if (debugFloatingNote) console.log('Command-Floating-Note', note);
        attachFloatingNote(tag, note);

        if (note.delay > 100) {
          tag.classList.add('note-delayed');
          if (note.isSystem) tag.classList.add('note-system');
        }

        return undefined;
      },
      ...more,
    } satisfies Partial<ButtonDefinition>;
  }

  /**
   * @returns
   * @internal
   */
  static build(name: string,
                translateKey: string,
                icon: string,
                uiOnly: boolean,
                partOfPage: boolean,
                more: Partial<ButtonDefinition>,
                ): CommandDefinition {
    const cmd = new CommandDefinition(name);

    // Toolbar API v2
    cmd.mergeDefaults(translateKey, icon, uiOnly, partOfPage, more);

    return cmd;
  }

  /**
   * @internal
   */
  static clone(command: CommandDefinition, name: string) {
    const clone = new CommandDefinition(name);
    clone.buttonDefaults = command.buttonDefaults;
    return clone;
  }
}
