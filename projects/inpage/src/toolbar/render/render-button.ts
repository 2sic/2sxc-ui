import { CommandNames, CommandParams } from '../../commands';
import { Debug } from '../../constants/debug';
import { ContextComplete, ContextCompleteWithButton } from '../../context/bundles/context-bundle-button';
import { ContextHelpers } from '../../context/bundles/ContextHelpers';
import { HtmlTools } from '../../html/dom-tools';
import { ButtonWithContext, BtnCmdHelpers } from '../config';
import { BuildRule } from '../rules/rule';
import { RenderPart } from './render-part-base';
import { ToolbarRenderer } from './toolbar-renderer';

/**
 * @internal
 */
export class RenderButton extends RenderPart {
  constructor(parent: ToolbarRenderer) {
    super(parent, "Rnd.Button");
  }

  render(ctx: ContextCompleteWithButton, groupIndex: number): HTMLElement {
    const button = ctx.button!; // never null, because ContextCompleteWithButton, but Types don't clearly show this
    const cl = this.log.call(
      "render",
      `context: obj, group: ${groupIndex}, btn: ${button.id}/${button.command?.name}`
    );
    const btnSafe = new ButtonWithContext(button, ctx);

    // check if we have rules and merge params into the button
    const rule = ContextHelpers.getRule(ctx);
    if (rule) cl.data("rule found, will try to merge params", rule);
    let params = BtnCmdHelpers.mergeParamsWithRulesAndClean(
      btnSafe.btnCommand(),
      rule
    );

    // if (rule?.settings)
      // params = {
      //   ...params,
      //   ...(rule?.settings ? { settings: rule.settings } : {})
      //   //settings: rule.settings
      // };

    const group = ctx.toolbar?.groups?.[groupIndex];
    const groupName = group?.name;

    const btnLink = document.createElement("a");

    const disabled = btnSafe.getDisabled();

    // If enabled, add onclick. Store as plain JavaScript to preserve even if DOM is serialized
    if (!disabled) {
      const runJs = this.generateRunJs(rule, ctx, params);
      btnLink.setAttribute("onclick", runJs);
    }

    // Add various classes
    const btnCommand = btnSafe.btnCommand()?.name;
    const classes =
      (disabled ? " disabled" : "") +
      (btnCommand ? ` sc-${btnCommand}` : "") +
      ` in-group-${groupIndex}` +
      (groupName ? ` in-group-${groupName}` : "") +
      " " +
      (rule?.ui.class ?? "") +
      " " +
      (rule?.ui.classes ?? "") +
      " " +
      btnSafe.getClasses() +
      " " +
      btnSafe.getDynClasses();
    cl.add("classes: " + classes);
    HtmlTools.addClasses(btnLink, classes);

    // set title for button, optionally with i18n
    this.setTitle(rule, btnLink, btnSafe);

    const divTag = document.createElement("div");
    
    const ui = rule?.ui;
    const customIcon = ui?.icon // Priority 1: icon on rule UI
      || ui?.icons?.['main'];   // Priority 2: main icon in icons object
    const icon = customIcon  // Priority 1 & 2: custom icon
      || btnSafe.getIcon()   // Priority 3: icon from button definition itself, value or function
      || '';
    divTag.appendChild(this.iconTag(icon));

    // Also check if we have a custom action icon or `false` to explicitly hide it
    const customActionIcon = ui?.icons?.['action'];
    // debug
    // console.log("icon main:", ui?.icons);
    // console.log("icon action:", ui?.icons?.['action']);

    // #dual-icon
    // if not explicitly disabled and we do have either a custom icon or action,
    // then add it in the corner
    if (customActionIcon !== 'false' && (!!customIcon || !!customActionIcon)) {
      // Only custom icons get a second indicator showing the original command,
      // for example a custom content-type icon with a small edit icon.
      const actionIconSvg = customActionIcon ?? btnSafe.getIcon(); // btnSafe.getDefaultIcon();
      const actionIcon = document.createElement("span");

      actionIcon.classList.add("sc-tb-icon-action");
      actionIcon.setAttribute("aria-hidden", "true");
      actionIcon.appendChild(this.iconTag(actionIconSvg));
      divTag.appendChild(actionIcon);
    }
    btnLink.appendChild(divTag);

    // set color - new in 10.27
    this.processColorRules(btnSafe, rule, ctx, divTag);

    // Attach the button's optional floating note.
    btnSafe.attachNote(ctx, btnLink);

    return cl.return(btnLink);
  }

  private setTitle(
    rule: BuildRule | null,
    btnLink: HTMLAnchorElement,
    btn: ButtonWithContext
  ) {
    const callLog = this.log.call("setTitles");
    const uiTitle = rule?.ui?.title;
    if (uiTitle) {
      if (uiTitle.indexOf("i18n:") === 0) {
        const i18nTitle = uiTitle.substring(5);
        callLog.add(`i18nTitle: ${i18nTitle}`);
        btnLink.setAttribute("data-i18n", `[title]${i18nTitle}`);
      } else {
        callLog.add(`uiTitle: ${uiTitle}`);
        btnLink.setAttribute("title", uiTitle);
      }
    } else {
      const i18nTitle = btn.getTitle();
      callLog.add(`i18nTitle: ${i18nTitle}`);
      if (i18nTitle)
        btnLink.setAttribute("data-i18n", `[title]${i18nTitle}`);
    }
    callLog.done();
  }

  private processColorRules(
    btn: ButtonWithContext,
    rule: BuildRule | null,
    ctx: ContextComplete,
    divTag: HTMLDivElement
  ) {
    const callLog = this.log.call("processColorRules");
    let color = rule?.ui?.color ?? btn.getColor() ?? ctx.toolbar?.settings?.color;

    // catch edge case where the color is something like 808080 - which is treated as a number
    if (color && typeof color === "number")
      color = (color as number).toString();
    if (color && typeof color === "string") {
      const parts = color.split(",");
      if (parts[0])
        divTag.style.background = correctColorCodes(parts[0]);
      if (parts[1])
        divTag.style.color = correctColorCodes(parts[1]);
    }

    return callLog.done(color ?? "no color");
  }

  private generateRunJs(
    rule: BuildRule | null,
    ctx: ContextComplete,
    params: CommandParams
  ) {
    // 2022-05-18 2dm: #CustomContext New we can override the context
    let modifyContext = rule?.context;
    modifyContext = (!modifyContext || Object.keys(modifyContext).length === 0)
      ? undefined
      : { ...modifyContext, complete: true };
    const targetContext = modifyContext
      ? JSON.stringify(modifyContext)
      : `${ctx.instance.id}, ${ctx.contentBlockReference.id}`;

    // Placing real JS on each button
    if (params?.action === CommandNames.code) {
      const { action, ...cleanParams } = params;
      const newP = { action: params.action, params: cleanParams };
      return `$2sxc(${targetContext}).cms.run(${JSON.stringify(newP)}, event);`;
    }
    return `$2sxc(${targetContext}).manage.run(${JSON.stringify(
      params
    )}, event);`;
  }

  private iconTag(icon: string): HTMLElement {
    const callLog = this.log.call("iconTag");
    if (icon.indexOf("<svg") > -1) {
      // Temporary dom element
      const symbol = document.createElement("template");
      symbol.innerHTML = icon;
      // Note: It would be tempting to set the viewBox here, but it's not possible
      // because we cannot calculate the size before rendering
      return callLog.return(symbol.content.firstChild as HTMLElement, icon);
    } else {
      const symbol = document.createElement("i");
      HtmlTools.addClasses(symbol, icon);
      symbol.setAttribute("aria-hidden", "true");
      return callLog.return(symbol, icon);
    }
  }
}

// detect Hex-colors 6-digits or 8 in case transparent
const colorDetect = '^([A-Fa-f0-9]{6,8})$';

function correctColorCodes(color: string) {
    if (color && color.match(colorDetect)) return '#' + color;
    return color;
}
