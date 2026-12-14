import { useState } from 'react';
import { createReportApi, type ReportReasonCode, type ReportTargetType } from '../api/reportApi';

export const useReport = () => {
  const [modalOpen, setModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const openModal = () => {
    setSubmitted(false);
    setError('');
    setModalOpen(true);
  };
  const closeModal = () => setModalOpen(false);

  const submit = async (targetType: ReportTargetType, targetId: number, reasonCode: ReportReasonCode, detail?: string) => {
    setSubmitting(true);
    setError('');
    try {
      await createReportApi({ targetType, targetId, reasonCode, detail });
      setSubmitted(true);
    } catch (e: unknown) {
      setError((e as { response?: { data?: { message?: string } } })?.response?.data?.message ?? '신고 중 오류가 발생했습니다.');
    } finally {
      setSubmitting(false);
    }
  };

  return { modalOpen, openModal, closeModal, submit, submitting, submitted, error };
};
