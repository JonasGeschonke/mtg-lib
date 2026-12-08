import { Pipe, PipeTransform } from '@angular/core';
import { LocationLike, locationPathLabels } from '../../../core/locations/location.service';

/**
 * Renders a Location option label with its full path, for example "Case A / Binder B".
 * Duplicate Location names stay distinguishable in selects and filter checkboxes.
 */
@Pipe({ name: 'locationPath' })
export class LocationPathPipe implements PipeTransform {
  private _source: readonly LocationLike[] | null = null;
  private _labels: ReadonlyMap<string, string> = new Map();

  transform(location: LocationLike, locations: readonly LocationLike[]): string {
    if (locations !== this._source) {
      this._source = locations;
      this._labels = locationPathLabels(locations);
    }

    return this._labels.get(location.id) ?? location.name;
  }
}
