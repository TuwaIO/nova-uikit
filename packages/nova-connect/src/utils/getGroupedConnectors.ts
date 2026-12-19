import { formatConnectorName, OrbitAdapter } from '@tuwaio/orbit-core';

import { Connector } from '../satellite';

/**
 * A wallet with its connectors on each network, returned by {@link getGroupedConnectors}.
 */
export interface GroupedConnector {
  /** Name of the first connector of the wallet */
  name: string;
  /** Icon of the first connector that has one (a data URL or URL) */
  icon?: string;
  /** Adapters on which the wallet has a connector */
  adapters: OrbitAdapter[];
  /** The connectors of the wallet, each with its adapter */
  connectors: (Connector & {
    /** Adapter of the connector */
    adapter: OrbitAdapter;
  })[];
}

/**
 * Parameters of {@link getGroupedConnectors}.
 */
export interface GetGroupedConnectorsParams {
  /** Connectors by adapter, as `getConnectors()` of the Satellite store returns them */
  connectors: Partial<Record<OrbitAdapter, Connector[]>>;
  /** Names of connectors to leave out, compared after `formatConnectorName` (default: `['injected']`) */
  excludeConnectors?: string[];
}

/**
 * Type for a safely processed connector
 */
type ProcessedConnector = {
  name: string;
  icon?: string;
  rdns?: string;
  id?: string;
  adapter: OrbitAdapter;
  originalConnector: Connector;
};

/**
 * Safely processes a connector and extracts its properties
 */
function processConnector(connector: unknown, adapter: OrbitAdapter): ProcessedConnector | null {
  if (!connector || typeof connector !== 'object') {
    return null;
  }

  const connectorObj = connector as Record<string, unknown>;

  if (!connectorObj.name || typeof connectorObj.name !== 'string') {
    return null;
  }

  // Extract the icon property safely
  let iconValue: string | undefined = undefined;
  if ('icon' in connectorObj) {
    const icon = connectorObj.icon;
    // Check if the icon is a string
    if (typeof icon === 'string') {
      iconValue = icon;
    }
    // If it's an object with a toString method, use that
    else if (icon && typeof icon === 'object' && 'toString' in icon && typeof icon.toString === 'function') {
      try {
        iconValue = icon.toString();
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
      } catch (e) {
        // Ignore errors in toString
      }
    }
  }

  const rdns =
    typeof connectorObj.rdns === 'string' && connectorObj.rdns.trim()
      ? connectorObj.rdns.trim().toLowerCase()
      : undefined;
  const id = typeof connectorObj.id === 'string' && connectorObj.id.trim() ? connectorObj.id.trim() : undefined;

  return {
    name: connectorObj.name,
    icon: iconValue,
    rdns,
    id,
    adapter,
    originalConnector: connectorObj as Connector,
  };
}

/**
 * Groups connectors of all adapters by wallet: connectors whose names give the same `formatConnectorName` (from
 * `@tuwaio/orbit-core`) belong to one wallet unless they represent distinct wallets (different `rdns` or distinct
 * connector IDs on the same adapter). Connectors without a name are skipped.
 *
 * @param params - See {@link GetGroupedConnectorsParams} (default: no connectors).
 * @returns The wallets sorted by name (case-insensitive).
 */
export function getGroupedConnectors(
  { connectors, excludeConnectors = ['injected'] }: GetGroupedConnectorsParams = { connectors: {} },
): GroupedConnector[] {
  // Input validation
  if (!connectors || Object.keys(connectors).length === 0) {
    return [];
  }

  // Create exclusion set for efficient lookup
  const excludeSet = new Set(excludeConnectors.map((name) => formatConnectorName(name)));

  // Process and collect all valid connectors
  const processedConnectors: ProcessedConnector[] = [];

  Object.entries(connectors).forEach(([adapterKey, adapterConnectors]) => {
    if (Array.isArray(adapterConnectors)) {
      const adapter = adapterKey as OrbitAdapter;

      adapterConnectors.forEach((connector) => {
        const processed = processConnector(connector, adapter);
        if (processed) {
          const formattedName = formatConnectorName(processed.name);
          if (!excludeSet.has(formattedName)) {
            processedConnectors.push(processed);
          }
        }
      });
    }
  });

  type GroupBucket = {
    group: GroupedConnector;
    rdns?: string;
    adapterIdentity: Map<OrbitAdapter, string | undefined>;
  };

  // Group by formatted wallet name while keeping distinct wallets (different rdns or same-adapter unique id) separate.
  const bucketsByName = new Map<string, GroupBucket[]>();

  processedConnectors.forEach((processed) => {
    const formattedName = formatConnectorName(processed.name);
    const candidates = bucketsByName.get(formattedName) ?? [];
    const identity = processed.rdns ?? processed.id;

    let bucket = candidates.find((candidate) => {
      // Connectors with different EIP-6963 rdns values are distinct wallets even if their names normalize identically.
      if (candidate.rdns && processed.rdns && candidate.rdns !== processed.rdns) {
        return false;
      }
      if (candidate.adapterIdentity.has(processed.adapter)) {
        const existingIdentity = candidate.adapterIdentity.get(processed.adapter);
        // Same adapter: merge only if both identify the same connector (or exact raw name when neither has id/rdns).
        if (identity || existingIdentity) return identity === existingIdentity;
        return candidate.group.name === processed.name;
      }
      return true;
    });

    if (!bucket) {
      bucket = {
        group: {
          name: processed.name,
          icon: processed.icon,
          adapters: [],
          connectors: [],
        },
        rdns: processed.rdns,
        adapterIdentity: new Map(),
      };
      candidates.push(bucket);
      bucketsByName.set(formattedName, candidates);
    } else if (!bucket.rdns && processed.rdns) {
      bucket.rdns = processed.rdns;
    }

    const { group } = bucket;

    // Add unique adapter
    if (!group.adapters.includes(processed.adapter)) {
      group.adapters.push(processed.adapter);
    }
    bucket.adapterIdentity.set(processed.adapter, identity);

    // Create a new object with the connector properties and add the adapter
    const connectorWithAdapter = Object.assign({}, processed.originalConnector, {
      adapter: processed.adapter,
    }) as Connector & { adapter: OrbitAdapter };

    group.connectors.push(connectorWithAdapter);

    // Update icon if not set
    if (!group.icon && processed.icon) {
      group.icon = processed.icon;
    }
  });

  // Return sorted array for consistent ordering
  return Array.from(bucketsByName.values())
    .flatMap((buckets) => buckets.map((bucket) => bucket.group))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}

/**
 * Checks whether any adapter has at least one connector.
 *
 * @param connectors - Connectors by adapter.
 * @returns `true` when one of the arrays is not empty.
 */
export function hasAvailableConnectors(connectors: Partial<Record<OrbitAdapter, Connector[]>>): boolean {
  return Object.values(connectors).some(
    (adapterConnectors) => Array.isArray(adapterConnectors) && adapterConnectors.length > 0,
  );
}
