import React, { ReactNode } from 'react';
import { FiEdit2, FiTrash2 } from 'react-icons/fi';

interface SwipeActionButtonProps {
  kind: 'delete' | 'edit';
  children?: ReactNode;
}

const SwipeActionButton: React.FC<SwipeActionButtonProps> = ({
  kind,
  children,
}) => (
  <div
    className={`swipe-action-btn swipe-action-${kind}`}
    aria-hidden
  >
    {children ?? (kind === 'delete' ? <FiTrash2 /> : <FiEdit2 />)}
  </div>
);

export default SwipeActionButton;
