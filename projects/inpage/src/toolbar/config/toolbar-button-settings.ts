import { TypeValue } from '../../core';
import { Note } from './Note';

/**
 * @internal
 */
export interface ToolbarButtonSettings {
  /*
   * The icon for the toolbar button.
   * Default is empty/undefined, in which case the default icon of the action is used.
   * 
   * Experimenting with alternative formats, incl. multiple icons for different states.
   */
  icon?: string;

  /**
   * Alternative icons for different states.
   * Key is the state name, value is the icon.
   */
  icons?: {
    // main?: string;
    // action?: string;
    [key: string]: string
  };

  /** #dual-icon
   * Show the command icon on custom-icon buttons; enabled by default.
   * WIP v23
   */
  // iconAction?: string | boolean;
  class?: string;
  color?: string;
  show?: boolean;
  code?: string;
  title?: string;

  /** WIP 15.04 */
  note?: Note;

  [key: string]: TypeValue | Note;
}
