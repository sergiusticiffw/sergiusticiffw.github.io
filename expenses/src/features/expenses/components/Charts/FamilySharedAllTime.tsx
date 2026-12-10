import React from 'react';
import FamilySharedBreakdown from './FamilySharedBreakdown';

export interface FamilySharedAllTimeProps {
  visible?: boolean;
}

/** Family shared all-time chart (thin wrapper around FamilySharedBreakdown). */
const FamilySharedAllTime: React.FC<FamilySharedAllTimeProps> = ({
  visible = true,
}) => <FamilySharedBreakdown mode="all" visible={visible} />;

export default FamilySharedAllTime;
