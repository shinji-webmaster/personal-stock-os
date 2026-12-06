import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyData, type StockData } from './model';
import { localStorageBackend, type StockStorage } from './storage';

export function useStock(storage: StockStorage = localStorageBackend) {
  const [data, setData] = useState<StockData>(emptyData);
  const [ready, setReady] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    storage.load().then((d) => {
      loaded.current = true;
      setData(d);
      setReady(true);
    });
  }, [storage]);

  useEffect(() => {
    if (loaded.current) void storage.save(data);
  }, [data, storage]);

  const update = useCallback((fn: (d: StockData) => StockData) => setData((d) => fn(d)), []);
  return { data, update, ready, replace: setData };
}
