import { createClient } from '@supabase/supabase-js';
import { CURRENT_SEASON_YEAR, MOCK_MODULES, MOCK_TOPICS, MOCK_QUESTIONS } from '../constants';
import { Module, Topic, Subtopic, Question, Plan, UserStats, PaymentRequest, BankDetails, NewsPost, Expense, Exam, ExamQuestion, ExamAttempt } from '../types';

// ==========================================
// CONFIGURATION
// ==========================================

// ⚠️ IMPORTANTE: PEGA AQUÍ TUS CREDENCIALES DE SUPABASE
const SUPABASE_URL = 'https://opszqrjbygrdmiwgbdyj.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9wc3pxcmpieWdyZG1pd2diZHlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njg4NDIyOTksImV4cCI6MjA4NDQxODI5OX0.dlhojQcpVToi9ajqCRm3t9ztddH6cFN3gnSOTHWM1MU';

// Set to TRUE to use the real database
const USE_DATABASE = true; 

// ==========================================
// CLIENT INITIALIZATION
// ==========================================

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ==========================================
// DATA SERVICE
// ==========================================

export const api = {
  exams: {
    getPublished: async (slug: string): Promise<{ exam: Exam; questions: ExamQuestion[]; latestAttempt?: ExamAttempt; review?: any[]; canStartNew?: boolean }> => {
      const { data, error } = await supabase.rpc('get_published_exam', { p_slug: slug });
      if (error) throw error;
      if (!data) throw new Error('El simulado no está disponible.');
      return data;
    },
    start: async (examId: string): Promise<ExamAttempt> => {
      const { data, error } = await supabase.rpc('start_exam_attempt', { p_exam_id: examId });
      if (error) throw error;
      return data;
    },
    saveAnswer: async (attemptId: string, questionId: string, optionId: string) => {
      const { error } = await supabase.rpc('save_exam_answer', {
        p_attempt_id: attemptId, p_question_id: questionId, p_option_id: optionId
      });
      if (error) throw error;
    },
    submit: async (attemptId: string): Promise<ExamAttempt> => {
      const { data, error } = await supabase.rpc('submit_exam_attempt', { p_attempt_id: attemptId });
      if (error) throw error;
      return data;
    },
    adminResults: async () => {
      const { data, error } = await supabase.rpc('admin_exam_results');
      if (error) throw error;
      return data || [];
    },
    adminAttempt: async (attemptId: string) => {
      const { data, error } = await supabase.rpc('admin_exam_attempt_detail', { p_attempt_id: attemptId });
      if (error) throw error;
      return data;
    },
    publishResults: async (examId: string, published: boolean) => {
      const { error } = await supabase.rpc('admin_publish_exam_results', { p_exam_id: examId, p_published: published });
      if (error) throw error;
    },
    grantRetry: async (examId: string, userId: string) => {
      const { error } = await supabase.rpc('admin_grant_exam_retry', { p_exam_id: examId, p_user_id: userId });
      if (error) throw error;
    }
  },
  
  // --- AUTHENTICATION ---
  
  auth: {
    signIn: async (email: string, password: string) => {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      return data;
    },

    signUp: async (email: string, password: string, fullName: string, birthDate: string, affiliation: string) => {
      const redirectUrl = typeof window !== 'undefined' ? window.location.origin : undefined;
      
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: redirectUrl,
          data: {
            full_name: fullName,
            birth_date: birthDate,
            affiliation: affiliation
          },
        },
      });
      if (error) throw error;
      return data;
    },

    signOut: async () => {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    },

    resetPassword: async (email: string) => {
      const redirectUrl = typeof window !== 'undefined' ? `${window.location.origin}/` : undefined;
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: redirectUrl,
      });
      if (error) throw error;
    },

    updatePassword: async (newPassword: string) => {
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      });
      if (error) throw error;
    },

    getUserProfile: async (userId: string) => {
      if (!USE_DATABASE) return { role: 'student', full_name: 'Test User', isActive: true };
      
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
      
      if (error) {
        return null;
      }
      return {
          ...data,
          isActive: data.is_active,
          planId: data.plan_id
      };
    },
    
    updateUserSessionId: async (userId: string, sessionId: string) => {
        if (!USE_DATABASE) return;
        const { error } = await supabase
            .from('profiles')
            .update({ last_session_id: sessionId })
            .eq('id', userId);
            
        if (error) console.error("Error updating session ID", error);
    }
  },

  // --- ADMIN: USERS ---
  
  getAllUsers: async () => {
    if (!USE_DATABASE) return [];

    const { data, error } = await supabase
      .from('profiles')
      .select('*') 
      .order('created_at', { ascending: false });

    if (error) {
        console.error("Error fetching users:", error);
        throw error;
    }
    
    // Fetch plans and this season's approved payments separately to avoid
    // relationship parsing errors and keep historical accounts intact.
    // Paraguay is UTC-3 at the season boundary. Keeping the offset explicit
    // prevents late Dec 31 activity from being counted as Jan 1.
    const seasonStart = `${CURRENT_SEASON_YEAR}-01-01T00:00:00-03:00`;
    const seasonEnd = `${CURRENT_SEASON_YEAR + 1}-01-01T00:00:00-03:00`;
    const [{ data: plansData }, { data: seasonPayments, error: paymentsError }] = await Promise.all([
        supabase.from('Plans').select('id_Plan, nombre, precio'),
        supabase
          .from('payment_requests')
          .select('user_id, plan_id, final_price, created_at')
          .eq('status', 'approved')
          .gte('created_at', seasonStart)
          .lt('created_at', seasonEnd)
    ]);

    if (paymentsError) throw paymentsError;

    return data.map((u: any) => {
        const userPlan = plansData?.find(p => p.id_Plan === u.plan_id);
        const userSeasonPayments = seasonPayments?.filter(payment => payment.user_id === u.id) || [];
        // The current plans do not register prices. An approved request is the
        // authoritative indication that the student paid/was validated.
        const paidInSeason = userSeasonPayments.length > 0;
        const hasSeasonAccess = userSeasonPayments.length > 0;
        return {
            ...u,
            isActive: u.is_active,
            planId: u.plan_id,
            planName: userPlan ? userPlan.nombre : undefined,
            isSeasonAccount: Boolean(u.created_at) && Number(new Intl.DateTimeFormat('en-US', {
                year: 'numeric',
                timeZone: 'America/Asuncion'
            }).format(new Date(u.created_at))) === CURRENT_SEASON_YEAR,
            paidInSeason,
            hasSeasonAccess,
            seasonPaymentCount: userSeasonPayments.length
        };
    });
  },

  updateUserStatus: async (userId: string, isActive: boolean) => {
      if (!USE_DATABASE) return;
      const { data, error } = await supabase
        .from('profiles')
        .update({ is_active: isActive })
        .eq('id', userId)
        .select();
      
      if (error) throw error;
      if (!data || data.length === 0) {
          throw new Error("No se pudo actualizar.");
      }
  },

  adminAssignPlan: async (userId: string, planId: string, notes: string) => {
      // 1. Create approved payment record so it shows in finances
      const { error: payError } = await supabase.from('payment_requests').insert([{
          user_id: userId,
          plan_id: parseInt(planId),
          status: 'approved',
          notes: notes,
          proof_url: 'manual_admin_assignment'
      }]);
      
      if (payError) throw payError;

      // 2. Update active profile
      await api.updateUserPlan(userId, planId);
  },

  // --- PAYMENTS & PLANS ---

  getBankDetails: async (): Promise<BankDetails> => {
      if (!USE_DATABASE) return { bankName: 'Ueno Bank', accountName: 'Anato Admin', alias: '0981123456', pixKey: 'email@pix.com' };

      const { data, error } = await supabase
        .from('app_settings')
        .select('value')
        .eq('key', 'bank_details')
        .single();
      
      if (error || !data) {
          return { bankName: 'Ueno Bank', accountName: 'AnatoPlus S.A.', alias: '0981-123-456', pixKey: '' };
      }

      return data.value as BankDetails;
  },

  updateBankDetails: async (details: BankDetails) => {
      if (!USE_DATABASE) return;

      const { error } = await supabase
        .from('app_settings')
        .upsert({ 
            key: 'bank_details', 
            value: details, 
            updated_at: new Date() 
        });
      
      if (error) throw error;
  },

  uploadPaymentProof: async (file: File, userId: string): Promise<string> => {
      const fileExt = file.name.split('.').pop();
      const fileName = `${userId}-${Math.random()}.${fileExt}`;
      const filePath = `${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('payment-proofs')
        .upload(filePath, file);

      if (uploadError) {
          throw uploadError;
      }

      const { data } = supabase.storage.from('payment-proofs').getPublicUrl(filePath);
      return data.publicUrl;
  },

  submitPaymentRequest: async (userId: string, planId: string, proofUrl: string) => {
      const { error } = await supabase.from('payment_requests').insert([{
          user_id: userId,
          plan_id: parseInt(planId),
          proof_url: proofUrl,
          status: 'pending'
      }]);

      if (error) throw error;
  },

  getPaymentRequests: async (): Promise<PaymentRequest[]> => {
      if (!USE_DATABASE) return [];

      const { data, error } = await supabase
        .from('payment_requests')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;

      // Fetch related data separately
      const { data: profilesData } = await supabase.from('profiles').select('id, full_name, email');
      const { data: plansData } = await supabase.from('Plans').select('id_Plan, nombre, precio');

      return data.map((req: any) => {
          const userProfile = profilesData?.find(p => p.id === req.user_id);
          const userPlan = plansData?.find(p => p.id_Plan === req.plan_id);
          return {
              id: req.id.toString(),
              userId: req.user_id,
              userName: userProfile?.full_name,
              userEmail: userProfile?.email,
              planId: req.plan_id.toString(),
              planName: userPlan?.nombre,
              planPrice: userPlan?.precio,
              finalPrice: req.final_price !== null ? req.final_price : undefined, 
              notes: req.notes,
              proofUrl: req.proof_url,
              status: req.status,
              createdAt: req.created_at
          };
      });
  },

  processPayment: async (
      requestId: string, 
      userId: string, 
      planId: string, 
      status: 'approved' | 'rejected',
      finalPrice?: number,
      notes?: string
  ) => {
      const updates: any = { status: status, updated_at: new Date() };
      
      // If provided, update price/notes (useful for Aval/Schools)
      if (finalPrice !== undefined) updates.final_price = finalPrice;
      if (notes !== undefined) updates.notes = notes;

      const { error } = await supabase
        .from('payment_requests')
        .update(updates)
        .eq('id', parseInt(requestId));

      if (error) throw error;

      if (status === 'approved') {
          await api.updateUserPlan(userId, planId);
      }
  },

  // Update amount and notes for a specific payment later
  updatePaymentDetails: async (requestId: string, finalPrice: number, notes: string) => {
      const { error } = await supabase
        .from('payment_requests')
        .update({ final_price: finalPrice, notes: notes })
        .eq('id', parseInt(requestId));
      
      if (error) throw error;
  },

  updateUserPlan: async (userId: string, planId: string) => {
      if (!USE_DATABASE) return;

      const { error } = await supabase
        .from('profiles')
        .update({ plan_id: parseInt(planId), is_active: true })
        .eq('id', userId);

      if (error) throw error;
  },

  getPlans: async (): Promise<Plan[]> => {
    if (!USE_DATABASE) return [];

    let { data, error } = await supabase
      .from('Plans')
      .select('*')
      .eq('is_active', true)
      .order('id_Plan', { ascending: true });

    // Safe deploy-order fallback until the two-plan migration is applied.
    if (error?.code === '42703') {
      const fallback = await supabase.from('Plans').select('*').order('id_Plan', { ascending: true });
      data = fallback.data;
      error = fallback.error;
    }

    if (error) {
        console.error("Error fetching plans:", error);
        throw error;
    }

    return data.map((p: any) => ({
        id: p.id_Plan.toString(),
        name: p.nombre,
        price: p.precio ?? undefined,
        description: p.descripcion,
        type: p.tipo_plan,
        createdAt: p.createdAt || p.created_at
    }));
  },

  createPlan: async (plan: Partial<Plan>) => {
    const { error } = await supabase.from('Plans').insert([{
        nombre: plan.name,
        // Kept only for compatibility with databases where precio is NOT NULL.
        // Existing plan prices are never overwritten by catalog edits.
        precio: 0,
        descripcion: plan.description,
        tipo_plan: plan.type,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
    }]);

    if (error) throw error;
  },

  updatePlan: async (id: string, updates: Partial<Plan>) => {
    const dbUpdates: any = {};
    if (updates.name) dbUpdates.nombre = updates.name;
    if (updates.price) dbUpdates.precio = updates.price;
    if (updates.description) dbUpdates.descripcion = updates.description;
    if (updates.type) dbUpdates.tipo_plan = updates.type;
    dbUpdates.updatedAt = new Date().toISOString(); 

    const { error } = await supabase
        .from('Plans')
        .update(dbUpdates)
        .eq('id_Plan', parseInt(id)); 

    if (error) throw error;
  },

  deletePlan: async (id: string) => {
    const { error } = await supabase
        .from('Plans')
        .delete()
        .eq('id_Plan', parseInt(id));

    if (error) {
        if (error.code === '23503') throw new Error("FK_CONSTRAINT");
        throw error;
    }
  },

  forceDeletePlan: async (id: string) => {
      const planId = parseInt(id);
      await supabase.from('profiles').update({ plan_id: null, is_active: false }).eq('plan_id', planId);
      await supabase.from('payment_requests').delete().eq('plan_id', planId);
      await supabase.from('Pagos').delete().eq('id_Plan', planId);
      const { error } = await supabase.from('Plans').delete().eq('id_Plan', planId);
      if (error) throw error;
  },

  // --- EXPENSES (FINANCES) ---
  
  getExpenses: async (): Promise<Expense[]> => {
      if (!USE_DATABASE) return [];

      const { data, error } = await supabase
        .from('expenses')
        .select('*')
        .order('date', { ascending: false });

      if (error) {
          // If table doesn't exist, we return empty to prevent crash, but console warn
          console.warn("Expenses table error (possibly missing):", error.message);
          return [];
      }

      return data.map((e: any) => ({
          id: e.id.toString(),
          description: e.description,
          amount: e.amount,
          paidBy: e.paid_by,
          date: e.date,
          category: e.category,
          type: e.type || 'expense' 
      }));
  },

  createExpense: async (expense: Partial<Expense>) => {
      const { error } = await supabase.from('expenses').insert([{
          description: expense.description,
          amount: expense.amount,
          paid_by: expense.paidBy,
          date: expense.date,
          category: expense.category,
          type: expense.type || 'expense',
          created_at: new Date()
      }]);
      if (error) throw error;
  },

  deleteExpense: async (id: string) => {
      const { error } = await supabase.from('expenses').delete().eq('id', id);
      if (error) throw error;
  },

  // --- MODULES ---

  getModules: async (userId?: string): Promise<Module[]> => {
    if (!USE_DATABASE) return MOCK_MODULES;

    let modulesQuery = supabase
      .from('Modulos')
      .select('*');

    // Supplying a user means this is a student-facing request. Admin module
    // management omits userId so hidden modules remain available to restore.
    if (userId) modulesQuery = modulesQuery.eq('visible_on_dashboard', true);

    let { data: modulesData, error: moduleError } = await modulesQuery.order('id_modulo');

    // Safe deploy-order fallback: keep the current dashboard working if the
    // frontend reaches production before the migration has been applied.
    if (userId && moduleError?.code === '42703') {
      const fallback = await supabase.from('Modulos').select('*').order('id_modulo');
      modulesData = fallback.data;
      moduleError = fallback.error;
    }

    if (moduleError) return [];

    let userProgress: any[] = [];
    if (userId) {
        const { data: progressData } = await supabase
            .from('progreso')
            .select('id_modulo, porcentaje')
            .eq('user_id', userId);
        if (progressData) userProgress = progressData;
    }

    return modulesData.map((row: any) => {
      const p = userProgress.find((up: any) => up.id_modulo === row.id_modulo);
      return {
          id: row.id_modulo.toString(),
          title: row.nombre_modulo,
          description: row.descripcion || 'Módulo de estudio', 
          imageUrl: row.imagen || 'https://picsum.photos/400/300',
          progress: p ? p.porcentaje : 0, 
          topicCount: 0,
          visibleOnDashboard: row.visible_on_dashboard !== false
      };
    });
  },

  createModule: async (module: Partial<Module>) => {
    const { data, error } = await supabase.from('Modulos').insert([{
        nombre_modulo: module.title,
        descripcion: module.description,
        imagen: module.imageUrl
    }]).select();
    if (error) throw error;
    return data;
  },

  updateModule: async (id: string, updates: Partial<Module>) => {
    const { error } = await supabase.from('Modulos').update({
        nombre_modulo: updates.title,
        descripcion: updates.description,
        imagen: updates.imageUrl
    }).eq('id_modulo', id);
    if (error) throw error;
  },

  updateModuleVisibility: async (id: string, visibleOnDashboard: boolean) => {
    const { error } = await supabase
      .from('Modulos')
      .update({ visible_on_dashboard: visibleOnDashboard })
      .eq('id_modulo', id);
    if (error) throw error;
  },

  deleteModule: async (id: string) => {
    const { error } = await supabase.from('Modulos').delete().eq('id_modulo', id);
    if (error) throw error;
  },

  // --- TOPICS & SUBTOPICS ---

  getAllTopics: async (): Promise<Topic[]> => {
     if (!USE_DATABASE) return MOCK_TOPICS;
     const { data, error } = await supabase.from('Temas').select('*, Modulos(nombre_modulo)').order('id_tema');
     if (error) return [];
     return data.map((row: any) => ({
        id: row.id_tema.toString(),
        moduleId: row.id_modulo.toString(),
        code: `T${row.id_tema}`,
        name: row.nombre_tema,
        isLocked: false,
        moduleName: row.Modulos?.nombre_modulo
     }));
  },

  getTopicsByModule: async (moduleId: string): Promise<Topic[]> => {
    if (!USE_DATABASE) return MOCK_TOPICS.filter(t => t.moduleId === moduleId);

    const { data, error } = await supabase
      .from('Temas')
      .select('*')
      .eq('id_modulo', moduleId)
      .order('nombre_tema');

    if (error) return [];

    return data.map((row: any) => ({
      id: row.id_tema.toString(),
      moduleId: row.id_modulo.toString(),
      code: `T${row.id_tema}`, 
      name: row.nombre_tema,
      isLocked: false
    }));
  },

  createTopic: async (topic: Partial<Topic>) => {
      const { error } = await supabase.from('Temas').insert([{
          id_modulo: topic.moduleId,
          nombre_tema: topic.name
      }]);
      if (error) throw error;
  },

  updateTopic: async (id: string, updates: Partial<Topic>) => {
      const { error } = await supabase.from('Temas').update({
          nombre_tema: updates.name,
          id_modulo: updates.moduleId
      }).eq('id_tema', id);
      if (error) throw error;
  },

  deleteTopic: async (id: string) => {
      const { error } = await supabase.from('Temas').delete().eq('id_tema', id);
      if (error) throw error;
  },

  getAllSubtopics: async () => {
      if (!USE_DATABASE) return [];
      const { data, error } = await supabase.from('Subtemas').select('*, Temas(nombre_tema)').order('id_subtema');
      if (error) return [];
      return data.map((row: any) => ({
          id: row.id_subtema,
          topicId: row.id_tema,
          name: row.nombre_subtema,
          topicName: row.Temas?.nombre_tema
      }));
  },

  getSubtopicsByTopic: async (topicId: string): Promise<Subtopic[]> => {
    if (!USE_DATABASE) return [];

    const { data, error } = await supabase
      .from('Subtemas')
      .select('*')
      .eq('id_tema', topicId)
      .order('nombre_subtema');

    if (error) return [];

    return data.map((row: any) => ({
      id: row.id_subtema.toString(),
      topicId: row.id_tema.toString(),
      name: row.nombre_subtema
    }));
  },

  createSubtopic: async (subtopic: { topicId: string, name: string }) => {
      const { error } = await supabase.from('Subtemas').insert([{
          id_tema: subtopic.topicId,
          nombre_subtema: subtopic.name
      }]);
      if (error) throw error;
  },

  updateSubtopic: async (id: string, updates: { topicId: string, name: string }) => {
    const { error } = await supabase.from('Subtemas').update({
        id_tema: updates.topicId,
        nombre_subtema: updates.name
    }).eq('id_subtema', id);
    if (error) throw error;
  },

  deleteSubtopic: async (id: string) => {
      const { error } = await supabase.from('Subtemas').delete().eq('id_subtema', id);
      if (error) throw error;
  },

  // --- QUESTIONS ---

  getAllQuestionsAdmin: async (subtopicId?: string) => {
    if (!USE_DATABASE) return [];
    
    let query = supabase
        .from('Pregunta')
        .select(`
            id_pregunta,
            texto_pregunta,
            explicacion_correcta,
            explicacion_incorrecta,
            imagen_video,
            id_subtema,
            Subtemas ( nombre_subtema, Temas ( nombre_tema ) )
        `)
        .order('id_pregunta', { ascending: false });

    if (subtopicId) {
        query = query.eq('id_subtema', subtopicId);
    } else {
        query = query.limit(200); 
    }

    const { data, error } = await query;
    if (error) return [];

    return data.map((q: any) => ({
        id: q.id_pregunta.toString(),
        text: q.texto_pregunta,
        explanationCorrect: q.explicacion_correcta,
        explanationIncorrect: q.explicacion_incorrecta,
        imageUrl: q.imagen_video,
        subtopicId: q.id_subtema,
        subtopicName: q.Subtemas?.nombre_subtema,
        topicName: q.Subtemas?.Temas?.nombre_tema
    }));
  },

  getQuestionDetails: async (id: string) => {
      const { data: q, error } = await supabase
        .from('Pregunta')
        .select(`*, Opcions (*)`)
        .eq('id_pregunta', id)
        .single();
      
      if (error) return null;

      const options = (q.Opcions || []).sort((a: any, b: any) => a.id_opcion - b.id_opcion);
      
      return {
          id: q.id_pregunta.toString(),
          text: q.texto_pregunta,
          explanationCorrect: q.explicacion_correcta,
          explanationIncorrect: q.explicacion_incorrecta,
          imageUrl: q.imagen_video,
          subtopicId: q.id_subtema,
          options: options.map((o: any) => ({
              id: o.id_opcion, 
              text: o.texto_opcion,
              isCorrect: o.es_correcta
          }))
      };
  },

  createQuestion: async (payload: { subtopicId: string, text: string, explanationCorrect: string, explanationIncorrect: string, imageUrl?: string, options: {text: string, isCorrect: boolean}[] }) => {
      const { data: qData, error: qError } = await supabase
        .from('Pregunta')
        .insert([{
            id_subtema: payload.subtopicId,
            texto_pregunta: payload.text,
            explicacion_correcta: payload.explanationCorrect,
            explicacion_incorrecta: payload.explanationIncorrect,
            imagen_video: payload.imageUrl || null,
            createdAt: new Date(),
            updatedAt: new Date()
        }])
        .select()
        .single();

      if (qError) throw qError;
      const questionId = qData.id_pregunta;

      const optionsPayload = payload.options.map(o => ({
          id_pregunta: questionId,
          texto_opcion: o.text,
          es_correcta: o.isCorrect,
          createdAt: new Date(),
          updatedAt: new Date()
      }));

      const { error: oError } = await supabase.from('Opcions').insert(optionsPayload);
      if (oError) throw oError;
  },

  updateQuestion: async (id: string, payload: { subtopicId: string, text: string, explanationCorrect: string, explanationIncorrect: string, imageUrl?: string, options: {id?: number, text: string, isCorrect: boolean}[] }) => {
      const { error } = await supabase.from('Pregunta').update({
          id_subtema: payload.subtopicId,
          texto_pregunta: payload.text,
          explicacion_correcta: payload.explanationCorrect,
          explicacion_incorrecta: payload.explanationIncorrect,
          imagen_video: payload.imageUrl,
          updatedAt: new Date()
      }).eq('id_pregunta', id);
      
      if (error) throw error;

      for (const opt of payload.options) {
          if (opt.id) {
               await supabase.from('Opcions').update({
                  texto_opcion: opt.text,
                  es_correcta: opt.isCorrect,
                  updatedAt: new Date()
              }).eq('id_opcion', opt.id);
          } else if (opt.text.trim() !== '') {
              await supabase.from('Opcions').insert({
                  id_pregunta: parseInt(id),
                  texto_opcion: opt.text,
                  es_correcta: opt.isCorrect,
                  createdAt: new Date(),
                  updatedAt: new Date()
              });
          }
      }
  },

  deleteQuestion: async (id: string) => {
      const { error } = await supabase.from('Pregunta').delete().eq('id_pregunta', id);
      if (error) throw error;
  },

  // --- PROGRESS & HISTORY ---

  recalculateModuleProgress: async (userId: string, moduleId: string): Promise<number> => {
      if (!USE_DATABASE) return 0;
      
      try {
        const { data: topics } = await supabase.from('Temas').select('id_tema').eq('id_modulo', moduleId);
        if(!topics?.length) return 0;
        const topicIds = topics.map(t => t.id_tema);

        const { data: subtopics } = await supabase.from('Subtemas').select('id_subtema').in('id_tema', topicIds);
        if(!subtopics?.length) return 0;
        const subtopicIds = subtopics.map(s => s.id_subtema);

        const { count: totalQuestions, error: countError } = await supabase
            .from('Pregunta')
            .select('id_pregunta', { count: 'exact', head: true })
            .in('id_subtema', subtopicIds);
        
        if (countError || !totalQuestions || totalQuestions === 0) return 0;

        const { data: questions } = await supabase
            .from('Pregunta')
            .select('id_pregunta')
            .in('id_subtema', subtopicIds);
        
        if (!questions?.length) return 0;
        const moduleQuestionIds = questions.map(q => q.id_pregunta);

        const { data: answers } = await supabase
            .from('user_answers')
            .select('question_id')
            .eq('user_id', userId)
            .eq('is_correct', true)
            .in('question_id', moduleQuestionIds);
        
        const uniqueCorrect = new Set(answers?.map(a => a.question_id)).size;
        const percentage = Math.min(100, Math.round((uniqueCorrect / totalQuestions) * 100));

        const { data: existing } = await supabase
            .from('progreso')
            .select('id')
            .eq('user_id', userId)
            .eq('id_modulo', moduleId)
            .single();

        if (existing) {
            await supabase.from('progreso').update({
                porcentaje: percentage,
                updated_at: new Date()
            }).eq('id', existing.id);
        } else {
            await supabase.from('progreso').insert({
                user_id: userId,
                id_modulo: parseInt(moduleId),
                porcentaje: percentage,
                updated_at: new Date()
            });
        }

        return percentage;
      } catch (error) {
          console.error("Error recalculating progress:", error);
          return 0;
      }
  },

  saveUserAnswers: async (
      userId: string, 
      answers: { questionId: string; selectedIndex: number; isCorrect: boolean }[]
  ) => {
      if (!USE_DATABASE) return;
      if (answers.length === 0) return;

      const payload = answers.map(a => ({
          user_id: userId,
          question_id: parseInt(a.questionId),
          selected_option_index: a.selectedIndex,
          is_correct: a.isCorrect,
          created_at: new Date()
      }));

      const { error } = await supabase.from('user_answers').insert(payload);
      
      if (error) console.warn("Could not save detailed question history.", error);
  },

  getUserStats: async (userId: string): Promise<UserStats> => {
      if (!USE_DATABASE) return { totalQuestions: 0, correctQuestions: 0, accuracy: 0, streakDays: 0 };
      
      const { count: total, error: tError } = await supabase
          .from('user_answers')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', userId);

      if (tError) {
          return { totalQuestions: 0, correctQuestions: 0, accuracy: 0, streakDays: 0 };
      }

      const { count: correct } = await supabase
        .from('user_answers')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_correct', true);
      
      const totalCount = total || 0;
      const correctCount = correct || 0;
      const accuracy = totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0;

      return {
          totalQuestions: totalCount,
          correctQuestions: correctCount,
          accuracy,
          streakDays: totalCount > 0 ? 1 : 0 
      };
  },

  getQuestionsBySubtopics: async (subtopicIds: string[]): Promise<Question[]> => {
    if (!USE_DATABASE || subtopicIds.length === 0) return [];

    const { data: questionsData, error: qError } = await supabase
      .from('Pregunta')
      .select(`
        id_pregunta,
        texto_pregunta,
        explicacion_correcta,
        explicacion_incorrecta,
        imagen_video,
        id_subtema,
        Subtemas ( id_tema ),
        Opcions (id_opcion, texto_opcion, es_correcta)
      `)
      .in('id_subtema', subtopicIds);

    if (qError) return [];

    return questionsData.map((q: any) => {
        const rawOptions = q.Opcions || [];
        const sortedOptions = rawOptions.sort((a: any, b: any) => a.id_opcion - b.id_opcion);
        const correctIndex = sortedOptions.findIndex((o: any) => o.es_correcta);
        const optionsText = sortedOptions.map((o: any) => o.texto_opcion);

        return {
            id: q.id_pregunta.toString(),
            topicId: q.Subtemas?.id_tema?.toString() || 'unknown', 
            text: q.texto_pregunta,
            options: optionsText,
            correctAnswerIndex: correctIndex === -1 ? 0 : correctIndex, 
            explanationCorrect: q.explicacion_correcta || '<p>¡Respuesta correcta!</p>',
            explanationIncorrect: q.explicacion_incorrecta || '<p>Respuesta incorrecta.</p>',
            imageUrl: q.imagen_video
        };
    });
  },

  getQuestionsFromModules: async (moduleIds: string[], limit = 20): Promise<Question[]> => {
    if (!USE_DATABASE) return [];

    const { data: temas } = await supabase.from('Temas').select('id_tema').in('id_modulo', moduleIds);
    if (!temas) return [];
    const temaIds = temas.map(t => t.id_tema);

    const { data: subtemas } = await supabase.from('Subtemas').select('id_subtema').in('id_tema', temaIds);
    if (!subtemas) return [];
    const subtemaIds = subtemas.map(s => s.id_subtema);

    const { data: questionsData } = await supabase
      .from('Pregunta')
      .select(`
        id_pregunta,
        texto_pregunta,
        explicacion_correcta,
        explicacion_incorrecta,
        imagen_video,
        Opcions (id_opcion, texto_opcion, es_correcta)
      `)
      .in('id_subtema', subtemaIds)
      .limit(50); 

    if (!questionsData) return [];

    return questionsData.map((q: any) => {
        const rawOptions = q.Opcions || [];
        const sortedOptions = rawOptions.sort((a: any, b: any) => a.id_opcion - b.id_opcion);
        const correctIndex = sortedOptions.findIndex((o: any) => o.es_correcta);
        
        return {
            id: q.id_pregunta.toString(),
            topicId: 'mixed',
            text: q.texto_pregunta,
            options: sortedOptions.map((o: any) => o.texto_opcion),
            correctAnswerIndex: correctIndex === -1 ? 0 : correctIndex,
            explanationCorrect: q.explicacion_correcta || '',
            explanationIncorrect: q.explicacion_incorrecta || '',
            imageUrl: q.imagen_video
        };
    });
  },

  // --- NEWS & NOVEDADES ---
  
  getNews: async (): Promise<NewsPost[]> => {
      // Fallback
      const MOCK_NEWS: NewsPost[] = [
          { id: '1', title: '¡Ingreso Top 10!', studentName: 'Sofia Martinez', message: 'Gracias a AnatoPlus pude organizar mis tiempos...', imageUrl: 'https://picsum.photos/id/64/200/200', date: '2023-12-15' },
      ];

      if (!USE_DATABASE) return MOCK_NEWS;

      const { data, error } = await supabase
        .from('novedades')
        .select('*')
        .order('created_at', { ascending: false });

      if (error || !data) return MOCK_NEWS;

      return data.map((n: any) => ({
          id: n.id.toString(),
          title: n.title,
          studentName: n.student_name,
          message: n.message,
          imageUrl: n.image_url,
          date: n.created_at
      }));
  },

  uploadNewsImage: async (file: File): Promise<string> => {
      if (!USE_DATABASE) return URL.createObjectURL(file);

      const fileExt = file.name.split('.').pop();
      const fileName = `news-${Date.now()}.${fileExt}`;
      const filePath = `${fileName}`;

      const { error: uploadError } = await supabase.storage
        .from('news-images') 
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('news-images').getPublicUrl(filePath);
      return data.publicUrl;
  },

  createNews: async (post: Partial<NewsPost>) => {
      const { error } = await supabase.from('novedades').insert([{
          title: post.title,
          student_name: post.studentName,
          message: post.message,
          image_url: post.imageUrl
      }]);
      if (error) throw error;
  },

  updateNews: async (id: string, post: Partial<NewsPost>) => {
      const { error } = await supabase.from('novedades').update({
          title: post.title,
          student_name: post.studentName,
          message: post.message,
          image_url: post.imageUrl
      }).eq('id', id);
      if (error) throw error;
  },

  deleteNews: async (id: string) => {
      const { error } = await supabase.from('novedades').delete().eq('id', id);
      if (error) throw error;
  }

};
