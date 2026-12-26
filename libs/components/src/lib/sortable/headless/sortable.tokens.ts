import { InjectionToken } from '@angular/core';
import { SortableItemDirective } from './sortable-item.directive';
import { SortableListDirective } from './sortable-list.directive';

export const SORTABLE_LIST_TOKEN = new InjectionToken<SortableListDirective>('SORTABLE_LIST_TOKEN');
export const SORTABLE_ITEM_TOKEN = new InjectionToken<SortableItemDirective>('SORTABLE_ITEM_TOKEN');
