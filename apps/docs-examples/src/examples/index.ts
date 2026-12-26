import { Type } from '@angular/core';
import { Routes } from '@angular/router';
import { CDK_ACCORDION_EXAMPLES } from './cdk-accordion';
import { CDK_BRACKET_EXAMPLES } from './cdk-bracket';
import { CDK_BREADCRUMB_EXAMPLES } from './cdk-breadcrumb';
import { CDK_BUTTON_EXAMPLES } from './cdk-button';
import { CDK_FORMS_EXAMPLES } from './cdk-forms';
import { CDK_CAROUSEL_EXAMPLES } from './cdk-carousel';
import { CDK_MASONRY_EXAMPLES } from './cdk-masonry';
import { CDK_PROGRESS_SPINNER_EXAMPLES } from './cdk-progress-spinner';
import { CDK_QUERY_ERROR_EXAMPLES } from './cdk-query-error';
import { CDK_PICTURE_EXAMPLES } from './cdk-picture';
import { CDK_PAGINATION_EXAMPLES } from './cdk-pagination';
import { CDK_SCROLLABLE_EXAMPLES } from './cdk-scrollable';
import { CDK_RICH_FILTER_EXAMPLES } from './cdk-rich-filter';
import { CDK_SKELETON_EXAMPLES } from './cdk-skeleton';
import { CDK_TABLE_EXAMPLES } from './cdk-table';
import { CDK_TABS_EXAMPLES } from './cdk-tabs';
import { CDK_TOGGLETIP_EXAMPLES } from './cdk-toggletip';
import { CDK_TOOLTIP_EXAMPLES } from './cdk-tooltip';
import { CDK_MENU_EXAMPLES } from './cdk-menu';
import { CDK_OVERLAYS_EXAMPLES } from './cdk-overlays';
import { COLLAPSE_EXAMPLES } from './collapse';
import { CONTENTFUL_RICH_TEXT_EXAMPLES } from './contentful-rich-text';
import { QUERY_QUERIES_EXAMPLES } from './query-queries';
import { QUERY_STACKS_EXAMPLES } from './query-stacks';
import { QUERY_FEATURES_EXAMPLES } from './query-features';
import { QUERY_DEVTOOLS_EXAMPLES } from './query-devtools';
import { ACCORDION_EXAMPLES } from './accordion';
import { AVATAR_EXAMPLES } from './avatar';
import { BADGE_EXAMPLES } from './badge';
import { BANNER_EXAMPLES } from './banner';
import { BUTTON_EXAMPLES } from './button';
import { BREADCRUMB_EXAMPLES } from './breadcrumb';
import { CALENDAR_EXAMPLES } from './calendar';
import { CAROUSEL_EXAMPLES } from './carousel';
import { CARD_EXAMPLES } from './card';
import { CASCADER_EXAMPLES } from './cascader';
import { CHART_EXAMPLES } from './chart';
import { CHIP_EXAMPLES } from './chip';
import { CHOICE_INPUTS_EXAMPLES } from './choice-inputs';
import { COMMAND_PALETTE_EXAMPLES } from './command-palette';
import { COPY_BUTTON_EXAMPLES } from './copy-button';
import { DATE_TIME_INPUTS_EXAMPLES } from './date-time-inputs';
import { DESCRIPTION_LIST_EXAMPLES } from './description-list';
import { DIVIDER_EXAMPLES } from './divider';
import { DROPZONE_EXAMPLES } from './dropzone';
import { EMPTY_STATE_EXAMPLES } from './empty-state';
import { FILTER_OVERLAY_EXAMPLES } from './filter-overlay';
import { FLOATING_ACTION_EXAMPLES } from './floating-action';
import { FORMS_EXAMPLES } from './forms';
import { GRID_EXAMPLES } from './grid';
import { ICON_EXAMPLES } from './icon';
import { KBD_EXAMPLES } from './kbd';
import { LOADER_EXAMPLES } from './loader';
import { MASONRY_EXAMPLES } from './masonry';
import { MENU_EXAMPLES } from './menu';
import { MIXED_STATE_EXAMPLES } from './mixed-state';
import { NOTIFICATION_EXAMPLES } from './notification';
import { OVERLAY_EXAMPLES } from './overlay';
import { PAGED_QUERY_TRIGGER_EXAMPLES } from './paged-query-trigger';
import { PAGINATION_EXAMPLES } from './pagination';
import { QUERY_ERROR_EXAMPLES } from './query-error';
import { RICH_TEXT_EDITOR_EXAMPLES } from './rich-text-editor';
import { PICTURE_EXAMPLES } from './picture';
import { PROGRESS_STEPS_EXAMPLES } from './progress-steps';
import { SCROLLABLE_EXAMPLES } from './scrollable';
import { SCROLLBAR_EXAMPLES } from './scrollbar';
import { SELECT_EXAMPLES } from './select';
import { SKELETON_EXAMPLES } from './skeleton';
import { SLIDER_EXAMPLES } from './slider';
import { SORTABLE_EXAMPLES } from './sortable';
import { STREAM_EXAMPLES } from './stream';
import { TABLE_EXAMPLES } from './table';
import { TABS_EXAMPLES } from './tabs';
import { THEMING_EXAMPLES } from './theming';
import { TEXT_INPUTS_EXAMPLES } from './text-inputs';
import { TIME_PICKER_EXAMPLES } from './time-picker';
import { TIMELINE_EXAMPLES } from './timeline';
import { TOGGLETIP_EXAMPLES } from './toggletip';
import { TOOLBAR_EXAMPLES } from './toolbar';
import { TREE_EXAMPLES } from './tree';
import { TOOLTIP_EXAMPLES } from './tooltip';
import { PIE_CHART_EXAMPLES } from './pie-chart';
import { LINE_CHART_EXAMPLES } from './line-chart';
import { SANKEY_CHART_EXAMPLES } from './sankey-chart';
import { STAT_TILE_EXAMPLES } from './stat-tile';
import { MATCH_EXAMPLES } from './match';
import { SPORT_RECIPES_EXAMPLES } from './sport-recipes';
import { BRACKET_ROUNDS_LIST_EXAMPLES } from './bracket-rounds-list';
import { BRACKET_EXAMPLES } from './bracket';
import { BRACKET_PREDICTION_EXAMPLES } from './bracket-prediction';
import { SCHEDULER_EXAMPLES } from './scheduler';
import { STANDINGS_EXAMPLES } from './standings';
import { STANDINGS_PICK_EXAMPLES } from './standings-pick';

export type RoutedExample = { component: Type<unknown>; routes: Routes };

export type ExampleLoader = () => Promise<Type<unknown> | RoutedExample>;

export const EXAMPLES: Record<string, ExampleLoader> = {
  ...COLLAPSE_EXAMPLES,
  ...CONTENTFUL_RICH_TEXT_EXAMPLES,
  ...QUERY_QUERIES_EXAMPLES,
  ...QUERY_STACKS_EXAMPLES,
  ...QUERY_FEATURES_EXAMPLES,
  ...QUERY_DEVTOOLS_EXAMPLES,
  ...CDK_ACCORDION_EXAMPLES,
  ...CDK_BRACKET_EXAMPLES,
  ...CDK_BREADCRUMB_EXAMPLES,
  ...CDK_BUTTON_EXAMPLES,
  ...CDK_FORMS_EXAMPLES,
  ...CDK_CAROUSEL_EXAMPLES,
  ...CDK_MASONRY_EXAMPLES,
  ...CDK_PROGRESS_SPINNER_EXAMPLES,
  ...CDK_QUERY_ERROR_EXAMPLES,
  ...CDK_PICTURE_EXAMPLES,
  ...CDK_PAGINATION_EXAMPLES,
  ...CDK_SCROLLABLE_EXAMPLES,
  ...CDK_RICH_FILTER_EXAMPLES,
  ...CDK_SKELETON_EXAMPLES,
  ...CDK_TABLE_EXAMPLES,
  ...CDK_TABS_EXAMPLES,
  ...CDK_TOGGLETIP_EXAMPLES,
  ...CDK_TOOLTIP_EXAMPLES,
  ...CDK_MENU_EXAMPLES,
  ...CDK_OVERLAYS_EXAMPLES,
  ...ACCORDION_EXAMPLES,
  ...AVATAR_EXAMPLES,
  ...BADGE_EXAMPLES,
  ...BANNER_EXAMPLES,
  ...BUTTON_EXAMPLES,
  ...BREADCRUMB_EXAMPLES,
  ...CAROUSEL_EXAMPLES,
  ...CARD_EXAMPLES,
  ...CASCADER_EXAMPLES,
  ...CHART_EXAMPLES,
  ...CHIP_EXAMPLES,
  ...CHOICE_INPUTS_EXAMPLES,
  ...COMMAND_PALETTE_EXAMPLES,
  ...COPY_BUTTON_EXAMPLES,
  ...DATE_TIME_INPUTS_EXAMPLES,
  ...DESCRIPTION_LIST_EXAMPLES,
  ...DIVIDER_EXAMPLES,
  ...DROPZONE_EXAMPLES,
  ...EMPTY_STATE_EXAMPLES,
  ...FILTER_OVERLAY_EXAMPLES,
  ...FLOATING_ACTION_EXAMPLES,
  ...FORMS_EXAMPLES,
  ...GRID_EXAMPLES,
  ...ICON_EXAMPLES,
  ...KBD_EXAMPLES,
  ...LOADER_EXAMPLES,
  ...MASONRY_EXAMPLES,
  ...MENU_EXAMPLES,
  ...MIXED_STATE_EXAMPLES,
  ...NOTIFICATION_EXAMPLES,
  ...OVERLAY_EXAMPLES,
  ...PAGED_QUERY_TRIGGER_EXAMPLES,
  ...PAGINATION_EXAMPLES,
  ...QUERY_ERROR_EXAMPLES,
  ...RICH_TEXT_EDITOR_EXAMPLES,
  ...PICTURE_EXAMPLES,
  ...PROGRESS_STEPS_EXAMPLES,
  ...SCROLLABLE_EXAMPLES,
  ...SCROLLBAR_EXAMPLES,
  ...SELECT_EXAMPLES,
  ...SKELETON_EXAMPLES,
  ...SLIDER_EXAMPLES,
  ...SORTABLE_EXAMPLES,
  ...STREAM_EXAMPLES,
  ...TABLE_EXAMPLES,
  ...TABS_EXAMPLES,
  ...THEMING_EXAMPLES,
  ...TEXT_INPUTS_EXAMPLES,
  ...TIME_PICKER_EXAMPLES,
  ...TIMELINE_EXAMPLES,
  ...TOGGLETIP_EXAMPLES,
  ...TOOLBAR_EXAMPLES,
  ...TREE_EXAMPLES,
  ...TOOLTIP_EXAMPLES,
  ...CALENDAR_EXAMPLES,
  ...PIE_CHART_EXAMPLES,
  ...LINE_CHART_EXAMPLES,
  ...SANKEY_CHART_EXAMPLES,
  ...STAT_TILE_EXAMPLES,
  ...MATCH_EXAMPLES,
  ...SPORT_RECIPES_EXAMPLES,
  ...BRACKET_ROUNDS_LIST_EXAMPLES,
  ...BRACKET_EXAMPLES,
  ...BRACKET_PREDICTION_EXAMPLES,
  ...SCHEDULER_EXAMPLES,
  ...STANDINGS_EXAMPLES,
  ...STANDINGS_PICK_EXAMPLES,
};
