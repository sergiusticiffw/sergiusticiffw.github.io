import { useState, useRef } from 'react';

interface SwipeActions {
  startX: number | null;
  startY: number | null;
  swipedItemId: string | null;
  deleteVisible: boolean;
  editVisible: boolean;
  extraRowStyle: React.CSSProperties;
  isSwiping: boolean | null;
  handleTouchStart: (
    e: React.TouchEvent<HTMLDivElement>,
    id: string,
    containerRef: React.RefObject<HTMLElement>
  ) => void;
  handleTouchMove: (
    e: React.TouchEvent<HTMLDivElement>,
    containerRef: React.RefObject<HTMLElement>
  ) => void;
  handleTouchEnd: (
    e: React.TouchEvent<HTMLDivElement>,
    containerRef: React.RefObject<HTMLElement>,
    id: string,
    handleEdit: (id: string) => void,
    setShowDeleteModal: (id: string) => void
  ) => void;
}

const RESIST_RATIO = 0.28;
const NEAR_DAMPING = 0.65;
const FAR_DAMPING = 0.35;
const ACTION_THRESHOLD = 40;
const SPRING_MS = 300;

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const dampSwipe = (distance: number, width: number) => {
  const resistStart = width * RESIST_RATIO;
  if (distance <= resistStart) return distance * NEAR_DAMPING;
  return resistStart * NEAR_DAMPING + (distance - resistStart) * FAR_DAMPING;
};

const useSwipeActions = (): SwipeActions => {
  const [startX, setStartX] = useState<number | null>(null);
  const [startY, setStartY] = useState<number | null>(null);
  const [swipedItemId, setSwipedItemId] = useState<string | null>(null);
  const [deleteVisible, setDeleteVisible] = useState<boolean>(false);
  const [editVisible, setEditVisible] = useState<boolean>(false);
  const [extraRowStyle] = useState<React.CSSProperties>({});
  const [isSwiping, setIsSwiping] = useState<boolean | null>(null);
  const startXRef = useRef<number | null>(null);
  const startYRef = useRef<number | null>(null);
  const swipedItemIdRef = useRef<string | null>(null);
  const isSwipingRef = useRef<boolean | null>(null);
  const scrollPositionRef = useRef<number>(0);
  const isFixedRef = useRef<boolean>(false);

  const isSafariIOS = useRef<boolean>(
    typeof window !== 'undefined' &&
      /iPad|iPhone|iPod/.test(navigator.userAgent) &&
      !(window as any).MSStream
  );

  const handleTouchStart = (
    e: React.TouchEvent<HTMLDivElement>,
    id: string,
    containerRef: React.RefObject<HTMLElement>
  ) => {
    const touch = e.touches[0];
    if (!touch) return;
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    swipedItemIdRef.current = id;
    isSwipingRef.current = null;
    setStartX(touch.clientX);
    setStartY(touch.clientY);
    setSwipedItemId(id);

    const row = containerRef.current?.querySelector(
      `[data-id="${id}"]`
    ) as HTMLElement | null;
    if (row) {
      row.style.transition = 'transform 0s';
    }
  };

  const handleTouchMove = (
    e: React.TouchEvent<HTMLDivElement>,
    containerRef: React.RefObject<HTMLElement>
  ) => {
    if (isSwipingRef.current === null) {
      const touch = e.touches[0];
      if (
        touch &&
        startXRef.current !== null &&
        startYRef.current !== null
      ) {
        const distanceX = startXRef.current - touch.clientX;
        const distanceY = startYRef.current - touch.clientY;
        const horizontal = Math.abs(distanceX) > Math.abs(distanceY);
        isSwipingRef.current = horizontal;
        setIsSwiping(horizontal);
        if (!horizontal) return;
      } else {
        return;
      }
    }

    if (!isSwipingRef.current) return;

    if (!isFixedRef.current) {
      isFixedRef.current = true;

      if (isSafariIOS.current) {
        if (containerRef.current) {
          containerRef.current.style.overflowX = 'hidden';
          containerRef.current.style.overflowY = 'auto';
          containerRef.current.style.webkitOverflowScrolling = 'auto';
          containerRef.current.style.willChange = 'transform';
          containerRef.current.style.overscrollBehaviorX = 'contain';
          containerRef.current.style.overscrollBehaviorY = 'contain';
          containerRef.current.style.pointerEvents = 'auto';
          containerRef.current.style.touchAction = 'pan-y pinch-zoom';
        }
        document.body.style.touchAction = 'pan-y';
        document.body.style.overscrollBehaviorX = 'contain';
        document.documentElement.style.overflowX = 'hidden';
        document.documentElement.style.touchAction = 'pan-y';
      } else {
        scrollPositionRef.current =
          window.pageYOffset || document.documentElement.scrollTop || 0;
        document.body.style.overflow = 'hidden';
        document.body.style.touchAction = 'none';
        document.body.style.position = 'fixed';
        document.body.style.top = `-${scrollPositionRef.current}px`;
        document.body.style.width = '100%';
        document.body.style.left = '0';
        document.body.style.right = '0';

        if (containerRef.current) {
          containerRef.current.style.overflowX = 'hidden';
          containerRef.current.style.overflowY = 'hidden';
        }
      }
    }

    const diff = e.touches[0].clientX - (startXRef.current ?? 0);
    const row = containerRef.current?.querySelector(
      `[data-id="${swipedItemIdRef.current}"]`
    ) as HTMLElement | null;
    if (!row) return;

    const width = row.getBoundingClientRect().width || 1;
    const absDiff = Math.abs(diff);
    const reduced = prefersReducedMotion();
    const travel = reduced ? absDiff : dampSwipe(absDiff, width);
    const signed = (diff >= 0 ? 1 : -1) * travel;
    const scale = reduced ? 1 : 1.015;
    row.style.transform = `translate3d(${signed}px, 0, 0) scale(${scale})`;

    setDeleteVisible(diff > 0);
    setEditVisible(diff < 0);
  };

  const handleTouchEnd = (
    e: React.TouchEvent<HTMLDivElement>,
    containerRef: React.RefObject<HTMLElement>,
    id: string,
    handleEdit: (id: string) => void,
    setShowDeleteModal: (id: string) => void
  ) => {
    if (isFixedRef.current) {
      if (isSafariIOS.current) {
        document.body.style.touchAction = '';
        document.body.style.overscrollBehaviorX = '';
        document.documentElement.style.overflowX = '';
        document.documentElement.style.touchAction = '';

        if (containerRef.current) {
          containerRef.current.style.overflowX = '';
          containerRef.current.style.overflowY = '';
          containerRef.current.style.webkitOverflowScrolling = 'touch';
          containerRef.current.style.willChange = '';
          containerRef.current.style.pointerEvents = '';
          containerRef.current.style.overscrollBehaviorX = '';
          containerRef.current.style.overscrollBehaviorY = '';
          containerRef.current.style.touchAction = '';
        }
      } else {
        document.body.style.overflow = '';
        document.body.style.touchAction = '';
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.width = '';
        document.body.style.left = '';
        document.body.style.right = '';
        window.scrollTo(0, scrollPositionRef.current);

        if (containerRef.current) {
          containerRef.current.style.overflowX = '';
          containerRef.current.style.overflowY = '';
        }
      }

      isFixedRef.current = false;
    }

    const touch = e.changedTouches[0];
    if (touch && startXRef.current !== null) {
      const endX = touch.clientX;
      const startAt = startXRef.current;
      const row = containerRef.current?.querySelector(
        `[data-id="${id}"]`
      ) as HTMLElement | null;

      if (isSwipingRef.current && row) {
        const diff = Math.abs(endX - startAt);
        const width = row.getBoundingClientRect().width || 1;
        if ((diff / width) * 100 > ACTION_THRESHOLD) {
          if (endX > startAt) {
            setShowDeleteModal(id);
          } else {
            handleEdit(id);
          }
        }
      }

      if (row) {
        const reduced = prefersReducedMotion();
        row.style.transition = reduced
          ? 'transform 0.2s ease'
          : 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
        row.style.transform = 'translate3d(0, 0, 0) scale(1)';
        window.setTimeout(() => {
          row.style.transition = '';
          row.style.transform = '';
        }, reduced ? 220 : SPRING_MS);
      }

      startXRef.current = null;
      startYRef.current = null;
      swipedItemIdRef.current = null;
      isSwipingRef.current = null;
      setStartX(null);
      setSwipedItemId(null);
      setDeleteVisible(false);
      setEditVisible(false);
      setIsSwiping(null);
    }
  };

  return {
    startX,
    startY,
    swipedItemId,
    deleteVisible,
    editVisible,
    extraRowStyle,
    isSwiping,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
  };
};

export default useSwipeActions;
